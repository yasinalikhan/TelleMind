package com.telemind.analytics.datasource;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.itextpdf.text.*;
import com.itextpdf.text.Font;
import com.itextpdf.text.pdf.PdfPCell;
import com.itextpdf.text.pdf.PdfPTable;
import com.itextpdf.text.pdf.PdfWriter;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Exports DataHub query result sets to CSV, Excel (XLSX), JSON, and PDF.
 */
@Service
public class ResultExportService {

    private final ObjectMapper objectMapper = new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT);

    public byte[] export(String format, String title, List<String> columns, List<Map<String, Object>> rows) {
        if (columns == null) columns = List.of();
        if (rows == null) rows = List.of();
        String fmt = format != null ? format.trim().toUpperCase() : "CSV";

        return switch (fmt) {
            case "XLSX", "EXCEL" -> toXlsx(title, columns, rows);
            case "JSON" -> toJson(rows);
            case "PDF" -> toPdf(title, columns, rows);
            default -> toCsv(columns, rows);
        };
    }

    private byte[] toCsv(List<String> columns, List<Map<String, Object>> rows) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < columns.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(escapeCsv(columns.get(i)));
        }
        sb.append('\n');

        for (Map<String, Object> row : rows) {
            for (int i = 0; i < columns.size(); i++) {
                if (i > 0) sb.append(',');
                Object val = row.get(columns.get(i));
                sb.append(escapeCsv(val != null ? String.valueOf(val) : ""));
            }
            sb.append('\n');
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private String escapeCsv(String val) {
        if (val == null) return "";
        if (val.contains(",") || val.contains("\"") || val.contains("\n") || val.contains("\r")) {
            return "\"" + val.replace("\"", "\"\"") + "\"";
        }
        return val;
    }

    private byte[] toJson(List<Map<String, Object>> rows) {
        try {
            return objectMapper.writeValueAsBytes(rows);
        } catch (Exception e) {
            throw new RuntimeException("Failed to serialize JSON export: " + e.getMessage(), e);
        }
    }

    private byte[] toXlsx(String title, List<String> columns, List<Map<String, Object>> rows) {
        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            String sheetName = (title != null && !title.isBlank())
                    ? title.replaceAll("[\\\\/*?:\\[\\]]", "_").substring(0, Math.min(title.length(), 28))
                    : "QueryResults";
            Sheet sheet = wb.createSheet(sheetName);

            CellStyle headerStyle = wb.createCellStyle();
            org.apache.poi.ss.usermodel.Font headerFont = wb.createFont();
            headerFont.setBold(true);
            headerFont.setColor(IndexedColors.WHITE.getIndex());
            headerStyle.setFont(headerFont);
            headerStyle.setFillForegroundColor(IndexedColors.DARK_BLUE.getIndex());
            headerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            Row headerRow = sheet.createRow(0);
            for (int c = 0; c < columns.size(); c++) {
                Cell cell = headerRow.createCell(c);
                cell.setCellValue(columns.get(c));
                cell.setCellStyle(headerStyle);
            }

            for (int r = 0; r < rows.size(); r++) {
                Row dataRow = sheet.createRow(r + 1);
                Map<String, Object> rowMap = rows.get(r);
                for (int c = 0; c < columns.size(); c++) {
                    Object val = rowMap.get(columns.get(c));
                    Cell cell = dataRow.createCell(c);
                    if (val instanceof Number num) {
                        cell.setCellValue(num.doubleValue());
                    } else if (val instanceof Boolean b) {
                        cell.setCellValue(b);
                    } else {
                        cell.setCellValue(val != null ? String.valueOf(val) : "");
                    }
                }
            }

            for (int c = 0; c < columns.size(); c++) {
                sheet.autoSizeColumn(c);
            }
            wb.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new RuntimeException("Failed to generate XLSX export: " + e.getMessage(), e);
        }
    }

    private byte[] toPdf(String title, List<String> columns, List<Map<String, Object>> rows) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Document document = new Document(PageSize.A4.rotate(), 24, 24, 28, 24);
            PdfWriter.getInstance(document, out);
            document.open();

            Font titleFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 14, new BaseColor(30, 41, 59));
            Font metaFont = FontFactory.getFont(FontFactory.HELVETICA, 9, BaseColor.GRAY);
            Font headerFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8, BaseColor.WHITE);
            Font cellFont = FontFactory.getFont(FontFactory.HELVETICA, 8, new BaseColor(30, 41, 59));

            document.add(new Paragraph(title != null && !title.isBlank() ? title : "TeleMind DataHub Query Results", titleFont));
            document.add(new Paragraph("Exported Rows: " + rows.size() + " | Columns: " + columns.size(), metaFont));
            document.add(Chunk.NEWLINE);

            if (!columns.isEmpty()) {
                int maxCols = Math.min(columns.size(), 16);
                PdfPTable table = new PdfPTable(maxCols);
                table.setWidthPercentage(100);
                table.setHeaderRows(1);

                for (int c = 0; c < maxCols; c++) {
                    PdfPCell cell = new PdfPCell(new Phrase(columns.get(c), headerFont));
                    cell.setBackgroundColor(new BaseColor(30, 41, 82));
                    cell.setPadding(5);
                    table.addCell(cell);
                }

                for (int r = 0; r < rows.size(); r++) {
                    Map<String, Object> row = rows.get(r);
                    BaseColor bg = (r % 2 == 1) ? new BaseColor(245, 247, 252) : BaseColor.WHITE;
                    for (int c = 0; c < maxCols; c++) {
                        Object val = row.get(columns.get(c));
                        PdfPCell cell = new PdfPCell(new Phrase(val != null ? String.valueOf(val) : "", cellFont));
                        cell.setBackgroundColor(bg);
                        cell.setPadding(4);
                        table.addCell(cell);
                    }
                }
                document.add(table);
            } else {
                document.add(new Paragraph("No columns in result set.", cellFont));
            }

            document.close();
            return out.toByteArray();
        } catch (Exception e) {
            throw new RuntimeException("Failed to generate PDF export: " + e.getMessage(), e);
        }
    }
}

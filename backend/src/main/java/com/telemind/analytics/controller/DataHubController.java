package com.telemind.analytics.controller;

import com.telemind.analytics.datasource.DataHubService;
import com.telemind.analytics.datasource.adapter.QueryEngineAdapter;
import com.telemind.analytics.model.QueryHistory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/datahub")
public class DataHubController {

    private final DataHubService dataHubService;

    public DataHubController(DataHubService dataHubService) {
        this.dataHubService = dataHubService;
    }

    @GetMapping("/{connectionId}/databases")
    public ResponseEntity<?> listDatabases(@PathVariable Long connectionId) {
        try {
            return ResponseEntity.ok(dataHubService.listDatabases(connectionId));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/{connectionId}/tables")
    public ResponseEntity<?> listTables(
            @PathVariable Long connectionId,
            @RequestParam(required = false) String database) {
        try {
            return ResponseEntity.ok(dataHubService.listTables(connectionId, database));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/{connectionId}/structure")
    public ResponseEntity<?> describeTable(
            @PathVariable Long connectionId,
            @RequestParam(required = false) String database,
            @RequestParam String table) {
        try {
            return ResponseEntity.ok(dataHubService.describeTable(connectionId, database, table));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/{connectionId}/preview")
    public ResponseEntity<?> previewTable(
            @PathVariable Long connectionId,
            @RequestParam(required = false) String database,
            @RequestParam String table,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int pageSize) {
        try {
            return ResponseEntity.ok(dataHubService.previewTable(connectionId, database, table, page, pageSize));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/{connectionId}/validate")
    public ResponseEntity<?> validateQuery(
            @PathVariable Long connectionId,
            @RequestBody Map<String, Object> body) {
        String query = (String) body.get("query");
        try {
            return ResponseEntity.ok(dataHubService.validateQuery(connectionId, query));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("valid", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/{connectionId}/query")
    public ResponseEntity<?> executeQuery(
            @PathVariable Long connectionId,
            @RequestBody Map<String, Object> body) {
        String query = (String) body.get("query");
        if (query == null || query.isBlank()) {
            query = (String) body.get("sql");
        }
        if (query == null || query.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Query text is required"));
        }

        String database = (String) body.get("database");
        String executionId = (String) body.get("executionId");
        int page = body.containsKey("page") && body.get("page") instanceof Number n ? n.intValue() : 0;
        int pageSize = body.containsKey("pageSize") && body.get("pageSize") instanceof Number n ? n.intValue() : 100;

        try {
            QueryEngineAdapter.QueryExecutionResult result =
                    dataHubService.executeQuery(connectionId, database, query, page, pageSize, executionId);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/query/{executionId}/stop")
    public ResponseEntity<?> stopQuery(@PathVariable String executionId) {
        boolean stopped = dataHubService.stopQuery(executionId);
        return ResponseEntity.ok(Map.of("stopped", stopped, "executionId", executionId));
    }

    @PostMapping("/{connectionId}/export")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> exportResults(
            @PathVariable Long connectionId,
            @RequestBody Map<String, Object> body) {
        String format = body.containsKey("format") ? String.valueOf(body.get("format")) : "CSV";
        String scope = body.containsKey("scope") ? String.valueOf(body.get("scope")) : "PAGE";
        String database = (String) body.get("database");
        String query = (String) body.get("query");
        List<String> columns = (List<String>) body.getOrDefault("columns", List.of());
        List<Map<String, Object>> rows = (List<Map<String, Object>>) body.getOrDefault("rows", List.of());

        try {
            byte[] bytes = dataHubService.exportResults(connectionId, database, query, format, scope, columns, rows);
            String fmtUpper = format.trim().toUpperCase();
            String ext = switch (fmtUpper) {
                case "XLSX", "EXCEL" -> "xlsx";
                case "JSON" -> "json";
                case "PDF" -> "pdf";
                default -> "csv";
            };
            MediaType mediaType = switch (fmtUpper) {
                case "XLSX", "EXCEL" -> MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
                case "JSON" -> MediaType.APPLICATION_JSON;
                case "PDF" -> MediaType.APPLICATION_PDF;
                default -> MediaType.parseMediaType("text/csv");
            };

            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"datahub-results." + ext + "\"")
                    .contentType(mediaType)
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/history")
    public ResponseEntity<List<QueryHistory>> getHistory(
            @RequestParam(required = false) Long connectionId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(dataHubService.getHistory(connectionId, status, search));
    }

    @DeleteMapping("/history/{id}")
    public ResponseEntity<?> deleteHistoryItem(@PathVariable Long id) {
        dataHubService.deleteHistoryItem(id);
        return ResponseEntity.ok(Map.of("success", true));
    }

    @DeleteMapping("/history")
    public ResponseEntity<?> clearHistory() {
        dataHubService.clearHistory();
        return ResponseEntity.ok(Map.of("success", true));
    }
}

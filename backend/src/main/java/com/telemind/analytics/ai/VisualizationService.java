package com.telemind.analytics.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.temporal.Temporal;
import java.util.*;

@Service
public class VisualizationService {

    private static final Logger log = LoggerFactory.getLogger(VisualizationService.class);

    private static final Set<String> CHART_TYPES = Set.of(
            "line", "bar", "column", "horizontal_bar", "stacked_bar",
            "pie", "donut", "area", "stacked_area", "scatter", "bubble",
            "heatmap", "gauge", "radar", "spider", "treemap", "funnel",
            "waterfall", "boxplot", "bullet", "candlestick", "polar",
            "sankey", "sparkline", "chord"
    );

    public record VisualizationDecision(
            String componentType,
            String title,
            Map<String, Object> props,
            List<Map<String, Object>> events
    ) {}

    public VisualizationDecision decideVisualization(String question, List<Map<String, Object>> data) {
        return decideVisualization(question, data, null);
    }

    public VisualizationDecision decideVisualization(String question, List<Map<String, Object>> data, String preferredVisualization) {
        if (data == null || data.isEmpty()) {
            Map<String, Object> props = new HashMap<>();
            props.put("title", "No Data Found");
            props.put("data", Collections.emptyList());
            return new VisualizationDecision("card", "No Data", props, Collections.emptyList());
        }

        String q = question != null ? question.toLowerCase() : "";
        Map<String, Object> firstRow = data.get(0);
        int rowCount = data.size();

        ColumnProfile profile = analyzeColumns(firstRow);

        // 1. Honor explicit user-selected visualization type (from UI dropdown / API parameter)
        String normalizedPref = normalizeVisualizationType(preferredVisualization);
        if (normalizedPref != null && !"auto".equals(normalizedPref)) {
            log.info("Honoring user-requested visualization: {}", normalizedPref);
            return buildDecisionForType(normalizedPref, q, data, profile);
        }

        // 2. Detect explicit visualization intent in natural language query
        String explicitFromText = detectExplicitTypeFromQuery(q);
        if (explicitFromText != null) {
            return buildDecisionForType(explicitFromText, q, data, profile);
        }

        // 3. Smart data-driven heuristics when user did not specify a chart type
        // 3a. Single row, single numeric/value column -> KPI Card (or Gauge if rate/health/sla)
        if (rowCount == 1 && profile.allColumns().size() == 1) {
            String colName = profile.allColumns().get(0);
            if (firstRow.get(colName) instanceof Number &&
                    (q.contains("percent") || q.contains("rate") || q.contains("health") || q.contains("efficiency") || q.contains("sla"))) {
                return buildDecisionForType("gauge", q, data, profile);
            }
            return buildDecisionForType("kpi", q, data, profile);
        }

        if (rowCount == 1 && !profile.numericCols().isEmpty() &&
                (q.contains("percent") || q.contains("rate") || q.contains("health") || q.contains("efficiency") || q.contains("sla"))) {
            return buildDecisionForType("gauge", q, data, profile);
        }

        // 3b. Correlation / relationship queries with 2+ numeric columns -> Scatter
        if (profile.numericCols().size() >= 2 &&
                (q.contains(" vs ") || q.contains("correlation") || q.contains("relationship"))) {
            return buildDecisionForType("scatter", q, data, profile);
        }

        // 3c. Geo Map if province column or map keyword
        if (profile.allColumns().contains("province") || q.contains("province")) {
            return buildDecisionForType("map", q, data, profile);
        }

        // 3d. Time series (date/timestamp column + numeric column) -> Line Chart
        if (!profile.dateCols().isEmpty() && !profile.numericCols().isEmpty()) {
            return buildDecisionForType("line", q, data, profile);
        }

        // 3e. Multiple numeric columns with categorical column (e.g. data_mb + voice_minutes by region) -> Bar / Stacked Bar
        if (!profile.categoricalCols().isEmpty() && profile.numericCols().size() >= 2 && rowCount <= 15) {
            return buildDecisionForType("bar", q, data, profile);
        }

        // 3f. 1 categorical + 1 numeric, <= 12 rows -> Pie/Donut for share/plan/status, Bar for comparison/region/revenue
        if (!profile.categoricalCols().isEmpty() && !profile.numericCols().isEmpty() && rowCount <= 15) {
            String catCol = profile.categoricalCols().get(0).toLowerCase();
            boolean looksLikeShare = q.contains("share") || q.contains("proportion") || q.contains("ratio")
                    || q.contains("distribution") || catCol.equals("plan") || catCol.equals("status");
            if (looksLikeShare && rowCount <= 10) {
                return buildDecisionForType(q.contains("ratio") || q.contains("share") ? "donut" : "pie", q, data, profile);
            }
            return buildDecisionForType("bar", q, data, profile);
        }

        // 3g. Fallback to rich interactive Data Table
        return buildDecisionForType("table", q, data, profile);
    }

    private String detectExplicitTypeFromQuery(String q) {
        if (q.contains("google map") || q.contains("gis") || q.contains("tower coordinates") || q.contains("telecom coverage") || q.contains("base station")) {
            return "google-map";
        }
        if (q.contains("link analysis") || q.contains("network graph") || q.contains("caller graph") || q.contains("fraud ring") || q.contains("cdr graph") || q.contains("handoff") || q.contains("connections")) {
            return "link-analysis";
        }
        if (q.contains("radar") || q.contains("spider")) return "radar";
        if (q.contains("treemap") || q.contains("tree map") || q.contains("hierarchical")) return "treemap";
        if (q.contains("funnel") || q.contains("conversion") || q.contains("pipeline")) return "funnel";
        if (q.contains("waterfall") || q.contains("variance") || q.contains("financial walk")) return "waterfall";
        if (q.contains("bullet") || q.contains("benchmark") || q.contains("sla target")) return "bullet";
        if (q.contains("candlestick") || q.contains("ohlc") || q.contains("volatility")) return "candlestick";
        if (q.contains("polar") || q.contains("rose chart") || q.contains("coxcomb")) return "polar";
        if (q.contains("sankey") || q.contains("flow")) return "sankey";
        if (q.contains("sparkline") || q.contains("velocity") || q.contains("scorecard")) return "sparkline";
        if (q.contains("boxplot") || q.contains("box plot") || q.contains("whisker") || q.contains("quartile") || q.contains("speed distribution")) return "boxplot";
        if (q.contains("chord") || q.contains("interconnect") || q.contains("dependency matrix")) return "chord";
        if (q.contains("stacked bar") || q.contains("stacked_bar") || q.contains("traffic mix")) return "stacked_bar";
        if (q.contains("horizontal bar") || q.contains("horizontal_bar") || q.contains("ranking") || q.contains("leaderboard")) return "horizontal_bar";
        if (q.contains("stacked area") || q.contains("stacked_area") || q.contains("4g vs 5g") || q.contains("traffic trajectory")) return "stacked_area";
        if (q.contains("heatmap") || q.contains("heat map") || q.contains("congestion matrix")) return "heatmap";
        if (q.contains("gauge") || q.contains("speedometer")) return "gauge";
        if (q.contains("bubble")) return "bubble";
        if (q.contains("scatter")) return "scatter";
        if (q.contains("donut") || q.contains("doughnut")) return "donut";
        if (q.contains("pie chart") || q.contains("pie graph") || q.contains("as pie") || q.contains("in pie") || q.matches(".*\\bpie\\b.*")) return "pie";
        if (q.contains("area chart") || q.contains("area graph") || q.contains("area plot") || q.contains("as area") || q.contains("in area")) return "area";
        if (q.contains("bar chart") || q.contains("bar graph") || q.contains("bar plot") || q.contains("column chart") || q.contains("as bar") || q.contains("in bar") || q.matches(".*\\bbars\\b.*")) return "bar";
        if (q.contains("line chart") || q.contains("line graph") || q.contains("line plot") || q.contains("as line") || q.contains("in line")) return "line";
        if (q.contains("table") || q.contains("tabular") || q.contains("spreadsheet") || q.contains("raw data") || q.contains("grid")) return "table";
        if (q.contains("kpi card") || q.contains("metric card") || q.contains("single kpi")) return "kpi";
        if (q.contains("map")) return "map";
        return null;
    }

    private String normalizeVisualizationType(String type) {
        if (type == null || type.isBlank()) return null;
        String t = type.trim().toLowerCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        if (t.equals("google_map") || t.equals("googlemap")) return "google-map";
        if (t.equals("link_analysis") || t.equals("linkanalysis")) return "link-analysis";
        if (t.equals("column")) return "bar";
        if (t.equals("spider")) return "radar";
        if (t.equals("doughnut")) return "donut";
        return t;
    }

    private VisualizationDecision buildDecisionForType(
            String type,
            String q,
            List<Map<String, Object>> data,
            ColumnProfile profile
    ) {
        Map<String, Object> firstRow = data.get(0);
        Map<String, Object> props = new HashMap<>();
        props.put("data", data);
        props.put("allColumns", profile.allColumns());
        props.put("numericColumns", profile.numericCols());
        props.put("categoricalColumns", profile.categoricalCols());
        props.put("dateColumns", profile.dateCols());

        String primaryCat = !profile.categoricalCols().isEmpty()
                ? profile.categoricalCols().get(0)
                : (!profile.dateCols().isEmpty() ? profile.dateCols().get(0) : profile.allColumns().get(0));
        String primaryDate = !profile.dateCols().isEmpty() ? profile.dateCols().get(0) : primaryCat;
        String primaryNum = !profile.numericCols().isEmpty()
                ? profile.numericCols().get(0)
                : profile.allColumns().stream().filter(c -> !c.equals(primaryCat)).findFirst().orElse(profile.allColumns().get(0));
        String secondaryNum = profile.numericCols().size() >= 2 ? profile.numericCols().get(1) : primaryNum;

        if ("google-map".equals(type)) {
            props.put("title", "Google Maps Telecom Geospatial Center");
            return new VisualizationDecision("google-map", "Google Maps Geospatial Network", props, Collections.emptyList());
        }

        if ("link-analysis".equals(type)) {
            props.put("title", "Telecom Link Analysis & Relationship Graph");
            return new VisualizationDecision("link-analysis", "Telecom Link Analysis Graph", props, Collections.emptyList());
        }

        if ("map".equals(type)) {
            String regionKey = profile.allColumns().contains("province") ? "province"
                    : (profile.allColumns().contains("region") ? "region" : primaryCat);
            props.put("title", "Regional Subscriber Distribution");
            props.put("regionKey", regionKey);
            props.put("valueKey", primaryNum);

            List<Map<String, Object>> events = new ArrayList<>();
            Map<String, Object> drillDownEvent = new HashMap<>();
            drillDownEvent.put("event", "click");
            Map<String, Object> action = new HashMap<>();
            action.put("type", "DRILL_DOWN");
            action.put("target", "subscriber_details");
            action.put("parameter", "region");
            drillDownEvent.put("action", action);
            events.add(drillDownEvent);

            return new VisualizationDecision("map", "Telecom Regional Map", props, events);
        }

        if ("kpi".equals(type)) {
            String valCol = !profile.numericCols().isEmpty() ? profile.numericCols().get(0) : profile.allColumns().get(0);
            Object val = firstRow.get(valCol);
            String title = formatTitle(valCol);
            props.put("title", title);
            props.put("value", val);
            props.put("metric", valCol);
            props.put("valueKey", valCol);
            return new VisualizationDecision("kpi", title, props, Collections.emptyList());
        }

        if ("table".equals(type)) {
            props.put("title", buildSmartTitle(q, "Query Results Data Table"));
            props.put("columns", profile.allColumns());
            return new VisualizationDecision("table", "Data Table Details", props, Collections.emptyList());
        }

        // Chart types
        String resolvedChartType = CHART_TYPES.contains(type) ? type : "bar";
        props.put("chartType", resolvedChartType);

        switch (resolvedChartType) {
            case "gauge" -> {
                props.put("title", formatTitle(primaryNum) + " Index");
                props.put("valueKey", primaryNum);
                return new VisualizationDecision("chart", formatTitle(primaryNum) + " Gauge", props, Collections.emptyList());
            }
            case "scatter", "bubble" -> {
                String xAxis = primaryNum;
                String yAxis = secondaryNum;
                if (profile.numericCols().size() >= 2) {
                    for (String col : profile.numericCols()) {
                        if (q.contains(col.toLowerCase() + " vs") || q.contains("show " + col.toLowerCase())) {
                            xAxis = col;
                        } else if (q.contains("vs " + col.toLowerCase()) || q.contains("and " + col.toLowerCase())) {
                            yAxis = col;
                        }
                    }
                    if (xAxis.equals(yAxis)) {
                        String finalX = xAxis;
                        yAxis = profile.numericCols().stream().filter(c -> !c.equals(finalX)).findFirst().orElse(yAxis);
                    }
                } else {
                    xAxis = primaryCat;
                    yAxis = primaryNum;
                }
                String title = formatTitle(xAxis) + " vs " + formatTitle(yAxis);
                props.put("title", title);
                props.put("xAxis", xAxis);
                props.put("yAxis", yAxis);
                props.put("labelKey", primaryCat);
                if (profile.numericCols().size() >= 3) {
                    props.put("sizeKey", profile.numericCols().get(2));
                }
                return new VisualizationDecision("chart", title, props, Collections.emptyList());
            }
            case "heatmap" -> {
                String yKey = profile.categoricalCols().size() >= 1 ? profile.categoricalCols().get(0) : primaryCat;
                String xKey = profile.categoricalCols().size() >= 2 ? profile.categoricalCols().get(1) : primaryCat;
                if (profile.allColumns().contains("tower") && profile.allColumns().contains("region")) {
                    xKey = "tower";
                    yKey = "region";
                }
                props.put("title", "Intensity Matrix Heatmap");
                props.put("xAxis", xKey);
                props.put("yAxis", yKey);
                props.put("valueKey", primaryNum);
                props.put("value", primaryNum);
                return new VisualizationDecision("chart", "Traffic Heatmap", props, Collections.emptyList());
            }
            case "line", "area", "stacked_area" -> {
                String xAxis = primaryDate;
                String yAxis = primaryNum;
                props.put("title", formatTitle(yAxis) + " Trend by " + formatTitle(xAxis));
                props.put("xAxis", xAxis);
                props.put("yAxis", yAxis);
                if (!profile.numericCols().isEmpty()) {
                    props.put("seriesKeys", profile.numericCols().subList(0, Math.min(4, profile.numericCols().size())));
                }
                String pageTitle = "line".equals(resolvedChartType) ? "Analytics Trend" : formatTitle(resolvedChartType) + " View";
                return new VisualizationDecision("chart", pageTitle, props, Collections.emptyList());
            }
            case "pie", "donut" -> {
                String title = formatTitle(primaryCat) + ("donut".equals(resolvedChartType) ? " Share" : " Distribution");
                props.put("title", title);
                props.put("labelKey", primaryCat);
                props.put("valueKey", primaryNum);
                props.put("xAxis", primaryCat);
                props.put("yAxis", primaryNum);
                return new VisualizationDecision("chart", formatTitle(primaryCat) + ("donut".equals(resolvedChartType) ? " Donut Share View" : " Distribution"), props, Collections.emptyList());
            }
            case "stacked_bar" -> {
                props.put("title", formatTitle(primaryCat) + " Multi-Metric Mix");
                props.put("xAxis", primaryCat);
                props.put("yAxis", primaryNum);
                if (!profile.numericCols().isEmpty()) {
                    props.put("seriesKeys", profile.numericCols().subList(0, Math.min(4, profile.numericCols().size())));
                }
                return new VisualizationDecision("chart", "Stacked Multi-Metric Bar", props, Collections.emptyList());
            }
            case "horizontal_bar" -> {
                String title = formatTitle(primaryNum) + " Leaderboard by " + formatTitle(primaryCat);
                props.put("title", title);
                props.put("xAxis", primaryCat);
                props.put("yAxis", primaryNum);
                props.put("labelKey", primaryCat);
                props.put("valueKey", primaryNum);
                return new VisualizationDecision("chart", title, props, Collections.emptyList());
            }
            case "bar" -> {
                String title = formatTitle(primaryNum) + " by " + formatTitle(primaryCat);
                props.put("title", title);
                props.put("xAxis", primaryCat);
                props.put("yAxis", primaryNum);
                props.put("labelKey", primaryCat);
                props.put("valueKey", primaryNum);

                List<Map<String, Object>> events = new ArrayList<>();
                if ("region".equalsIgnoreCase(primaryCat)) {
                    Map<String, Object> clickEvent = new HashMap<>();
                    clickEvent.put("event", "click");
                    Map<String, Object> action = new HashMap<>();
                    action.put("type", "DRILL_DOWN");
                    action.put("target", "region_detail");
                    action.put("parameter", "region");
                    clickEvent.put("action", action);
                    events.add(clickEvent);
                }
                return new VisualizationDecision("chart", title, props, events);
            }
            default -> {
                // Specialized BI charts: radar, treemap, funnel, waterfall, boxplot, bullet, candlestick, polar, sankey, sparkline, chord
                String title = formatTitle(resolvedChartType) + " — " + formatTitle(primaryNum) + " by " + formatTitle(primaryCat);
                props.put("title", title);
                props.put("xAxis", primaryCat);
                props.put("yAxis", primaryNum);
                props.put("labelKey", primaryCat);
                props.put("valueKey", primaryNum);
                if (profile.numericCols().size() >= 2) {
                    props.put("targetKey", profile.numericCols().get(1));
                    props.put("seriesKeys", profile.numericCols().subList(0, Math.min(4, profile.numericCols().size())));
                }
                return new VisualizationDecision("chart", formatTitle(resolvedChartType), props, Collections.emptyList());
            }
        }
    }

    private ColumnProfile analyzeColumns(Map<String, Object> firstRow) {
        List<String> allCols = new ArrayList<>();
        List<String> numericCols = new ArrayList<>();
        List<String> dateCols = new ArrayList<>();
        List<String> categoricalCols = new ArrayList<>();

        for (Map.Entry<String, Object> entry : firstRow.entrySet()) {
            String col = entry.getKey();
            if ("tenant_id".equalsIgnoreCase(col)) continue;
            allCols.add(col);
            if ("id".equalsIgnoreCase(col)) continue;

            Object val = entry.getValue();
            String colLower = col.toLowerCase(Locale.ROOT);
            boolean looksLikeDate = val instanceof Date || val instanceof Temporal
                    || colLower.equals("date") || colLower.equals("timestamp")
                    || colLower.endsWith("_date") || colLower.endsWith("_time") || colLower.contains("recorded_date");

            if (val instanceof Number) {
                numericCols.add(col);
            } else if (looksLikeDate) {
                dateCols.add(col);
            } else {
                categoricalCols.add(col);
            }
        }

        if (allCols.isEmpty() && firstRow.containsKey("id")) {
            allCols.add("id");
        }

        return new ColumnProfile(allCols, numericCols, dateCols, categoricalCols);
    }

    private record ColumnProfile(
            List<String> allColumns,
            List<String> numericCols,
            List<String> dateCols,
            List<String> categoricalCols
    ) {}

    private String buildSmartTitle(String q, String fallback) {
        if (q == null || q.isBlank() || q.startsWith("select ") || q.startsWith("with ")) {
            return fallback;
        }
        String clean = q.trim();
        return Character.toUpperCase(clean.charAt(0)) + clean.substring(1);
    }

    private String formatTitle(String colName) {
        if (colName == null || colName.isBlank()) return "Metric";
        String title = colName.replace("_", " ").trim();
        return Character.toUpperCase(title.charAt(0)) + title.substring(1);
    }
}

package com.telemind.analytics.query;

import com.telemind.analytics.model.CustomDataset;
import com.telemind.analytics.repository.CustomDatasetRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class SqlGeneratorService {

    private static final Logger log = LoggerFactory.getLogger(SqlGeneratorService.class);

    private final HttpClient httpClient;
    private final CustomDatasetRepository customDatasetRepository;
    private final com.telemind.analytics.semantic.SemanticCatalogService semanticCatalogService;

    @Value("${openai.api.key:}")
    private String apiKey;

    // Default points to Ollama running on the host
    @Value("${openai.api.url:http://localhost:11434/v1/chat/completions}")
    private String apiUrl;

    @Value("${openai.model:llama3}")
    private String model;

    @org.springframework.beans.factory.annotation.Autowired
    public SqlGeneratorService(
            CustomDatasetRepository customDatasetRepository,
            com.telemind.analytics.semantic.SemanticCatalogService semanticCatalogService) {
        this.customDatasetRepository = customDatasetRepository;
        this.semanticCatalogService = semanticCatalogService;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .build();
    }

    public String generateSql(String question) {
        String tenantId = com.telemind.analytics.security.TenantContext.getCurrentTenant();
        validateCustomDatasetReference(question, tenantId);

        // If user provided a direct SQL query, execute directly (resolving any custom dataset alias to its physical table)
        String trimmed = question.trim();
        String lowerTrimmed = trimmed.toLowerCase();
        if (lowerTrimmed.startsWith("select") || lowerTrimmed.startsWith("with")) {
            log.info("Detected direct SQL query, bypassing translation: {}", trimmed);
            String cleaned = trimmed.replaceAll(";\\s*$", "");
            return resolveCustomDatasetTableNames(cleaned, tenantId);
        }

        // Try Ollama/AI if configured (non-empty api key field, or Ollama doesn't need one)
        if (apiUrl != null && apiUrl.contains("11434")) {
            // Ollama — always try AI path
            try {
                log.info("Generating SQL using local Ollama ({}): {}", model, apiUrl);
                return generateSqlWithAi(question);
            } catch (Exception e) {
                log.warn("Ollama SQL generation failed ({}), falling back to heuristics: {}", e.getClass().getSimpleName(), e.getMessage());
            }
        } else if (apiKey != null && !apiKey.trim().isEmpty()) {
            // OpenAI-compatible external API
            try {
                log.info("Generating SQL using external AI API: {}", apiUrl);
                return generateSqlWithAi(question);
            } catch (Exception e) {
                log.warn("AI SQL generation failed, falling back to heuristics: {}", e.getMessage());
            }
        } else {
            log.info("No AI configured. Using local Heuristics Engine.");
        }

        return generateSqlWithHeuristics(question);
    }

    private String generateSqlWithAi(String question) throws Exception {
        String tenantId = com.telemind.analytics.security.TenantContext.getCurrentTenant();
        StringBuilder customSchemaPrompt = new StringBuilder();
        if (tenantId != null) {
            try {
                List<CustomDataset> datasets = customDatasetRepository.findByTenantId(tenantId);
                for (CustomDataset ds : datasets) {
                    String schemaJson = ds.getSchemaJson();
                    com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                    Map<String, String> columns = mapper.readValue(schemaJson, Map.class);
                    String fullTableName = "ds_" + tenantId.replace("-", "_") + "_" + ds.getTableName();
                    customSchemaPrompt.append("  ").append(fullTableName).append(" (id SERIAL PK, ");
                    for (Map.Entry<String, String> entry : columns.entrySet()) {
                        customSchemaPrompt.append(entry.getKey()).append(" ").append(entry.getValue()).append(", ");
                    }
                    customSchemaPrompt.append("tenant_id VARCHAR)\n");
                }
            } catch (Exception e) {
                log.error("Failed to build custom schema prompt", e);
            }
        }

        String semanticMetricsPrompt = semanticCatalogService != null ? semanticCatalogService.getCertifiedMetricsPrompt() : "";

        String systemMessage = "You are a PostgreSQL SQL expert for a telecom analytics platform. " +
                "Translate natural language into a single, valid PostgreSQL SELECT query only. " +
                "\n\nEXACT DATABASE SCHEMA (column types matter):\n" +
                "  subscriber (id BIGSERIAL PK, msisdn VARCHAR, region VARCHAR, plan VARCHAR, status VARCHAR, recharge_amount NUMERIC, signup_date DATE, tenant_id VARCHAR)\n" +
                "  revenue    (id BIGSERIAL PK, date DATE, region VARCHAR, amount NUMERIC, category VARCHAR, tenant_id VARCHAR)\n" +
                "  usage      (id BIGSERIAL PK, tower VARCHAR, region VARCHAR, data_mb NUMERIC, voice_minutes INT, timestamp TIMESTAMP, tenant_id VARCHAR)\n" +
                customSchemaPrompt.toString() +
                semanticMetricsPrompt +
                "\nCRITICAL RULES:\n" +
                "1. NEVER JOIN subscriber.id (BIGINT) with usage.tenant_id (VARCHAR) — they are INCOMPATIBLE types.\n" +
                "2. The tables are INDEPENDENT — each has its own tenant_id. Do NOT join them unless the question explicitly asks for a cross-table query.\n" +
                "3. For 'data usage by region': SELECT region, SUM(data_mb) AS data_mb FROM usage GROUP BY region ORDER BY data_mb DESC\n" +
                "4. For 'revenue trend': SELECT date, SUM(amount) AS amount FROM revenue GROUP BY date ORDER BY date\n" +
                "5. Use CURRENT_DATE for today. Date math: CURRENT_DATE - INTERVAL '30 days'. Never use TODAY() or DATEADD.\n" +
                "6. Return ONLY the raw SQL — no markdown, no explanation, no code fences, no semicolons.\n" +
                "7. NEVER use placeholder text like <tenant_id>, {tenant_id}, or :tenant_id — omit WHERE tenant_id entirely; it is injected automatically.\n" +
                "8. If the user refers to a custom dataset name (e.g. 'sales_data'), write the SQL query targeting its dynamic table name (e.g. 'ds_" + (tenantId != null ? tenantId.replace("-", "_") : "tenant_id") + "_sales_data').\n" +
                "\nEXAMPLES:\n" +
                "Q: Show data usage by region → SELECT region, SUM(data_mb) AS data_mb, SUM(voice_minutes) AS voice_minutes FROM usage GROUP BY region ORDER BY data_mb DESC\n" +
                "Q: Revenue last 30 days → SELECT date, SUM(amount) AS amount FROM revenue WHERE date >= CURRENT_DATE - INTERVAL '30 days' GROUP BY date ORDER BY date\n" +
                "Q: Top 10 subscribers by recharge → SELECT msisdn, region, recharge_amount FROM subscriber ORDER BY recharge_amount DESC LIMIT 10\n" +
                "Q: Inactive subscribers → SELECT msisdn, region, plan, status FROM subscriber WHERE status = 'Inactive'";

        // Build JSON payload — escape for embedding in JSON string
        String escapedSystem = systemMessage.replace("\"", "\\\"").replace("\n", "\\n");
        String escapedQuestion = question.replace("\"", "\\\"");

        String payload = """
                {
                  "model": "%s",
                  "messages": [
                    {"role": "system", "content": "%s"},
                    {"role": "user", "content": "%s"}
                  ],
                  "temperature": 0.0,
                  "stream": false
                }
                """.formatted(model, escapedSystem, escapedQuestion);

        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(apiUrl))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .timeout(Duration.ofSeconds(180)); // Ollama cold-start can take 2-3 min on first load

        // Add Authorization only if API key is provided (not needed for Ollama)
        if (apiKey != null && !apiKey.trim().isEmpty()) {
            builder.header("Authorization", "Bearer " + apiKey);
        }

        HttpResponse<String> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        log.debug("AI response status: {}", response.statusCode());

        if (response.statusCode() == 200) {
            String body = response.body();
            try {
                com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                com.fasterxml.jackson.databind.JsonNode root = mapper.readTree(body);
                com.fasterxml.jackson.databind.JsonNode choices = root.path("choices");
                if (choices.isArray() && choices.size() > 0) {
                    com.fasterxml.jackson.databind.JsonNode message = choices.get(0).path("message");
                    com.fasterxml.jackson.databind.JsonNode content = message.path("content");
                    if (!content.isMissingNode() && content.isTextual()) {
                        String sql = content.asText()
                                .replace("```sql", "")
                                .replace("```", "")
                                .trim()
                                .replaceAll(";\\s*$", ""); // JDBC rejects trailing semicolons

                        // Sanity check — must be a SELECT statement
                        if (!sql.toLowerCase().startsWith("select")) {
                            log.warn("AI returned non-SELECT response, falling back to heuristics. Got: {}", sql.substring(0, Math.min(120, sql.length())));
                            throw new RuntimeException("AI response is not a valid SELECT query");
                        }

                        log.info("AI generated SQL: {}", sql);
                        return sql;
                    }
                }
            } catch (Exception e) {
                log.error("Failed to parse AI JSON response", e);
            }
        }
        throw new RuntimeException("AI API error: HTTP " + response.statusCode() + " → " + response.body().substring(0, Math.min(200, response.body().length())));
    }

    private String generateSqlWithHeuristics(String question) {
        String q = question.toLowerCase().trim();
        log.info("Using heuristics engine for: {}", question);

        // 0. Check Semantic Metric Store first for certified metric definitions
        if (semanticCatalogService != null) {
            Optional<String> semanticQuery = semanticCatalogService.resolveSemanticQuery(question);
            if (semanticQuery.isPresent()) {
                log.info("Semantic Layer successfully matched and generated certified query: {}", semanticQuery.get());
                return semanticQuery.get();
            }
        }

        // Google Map query
        if (q.contains("google map") || q.contains("base station") || q.contains("tower coordinates") || q.contains("gis")) {
            return "SELECT tower, region, data_mb, voice_minutes, timestamp FROM usage ORDER BY data_mb DESC";
        }

        // Link Analysis query
        if (q.contains("link analysis") || q.contains("network graph") || q.contains("caller graph") || q.contains("fraud ring") || q.contains("connections")) {
            return "SELECT msisdn, region, plan, status, recharge_amount, signup_date FROM subscriber ORDER BY recharge_amount DESC";
        }

        // Bullet SLA benchmark
        if (q.contains("bullet") || q.contains("benchmark") || q.contains("sla target") || q.contains("kpi target")) {
            return "SELECT kpi_name, metric_value, target_value FROM telecom_kpis ORDER BY kpi_name";
        }

        // Radial Gauge / Speedometer SLA
        if (q.contains("gauge") || q.contains("speedometer") || q.contains("sla health") || q.contains("uptime percentage") || q.contains("network availability")) {
            return "SELECT metric_value AS value FROM telecom_kpis WHERE category = 'SLA' LIMIT 1";
        }

        // Sparkline Weekly Velocity
        if (q.contains("sparkline") || q.contains("velocity") || q.contains("scorecard")) {
            return "SELECT date, SUM(amount) AS amount FROM revenue GROUP BY date ORDER BY date LIMIT 14";
        }

        // Funnel subscriber acquisition
        if (q.contains("funnel") || q.contains("pipeline") || q.contains("conversion")) {
            return "SELECT status, COUNT(*) AS count FROM subscriber GROUP BY status ORDER BY count DESC";
        }

        // Waterfall revenue variance walk
        if (q.contains("waterfall") || q.contains("financial walk") || q.contains("revenue walk") || q.contains("variance")) {
            return "SELECT category, SUM(amount) AS amount FROM revenue GROUP BY category ORDER BY amount DESC";
        }

        // Radar / Spider operational profile
        if (q.contains("radar") || q.contains("spider") || q.contains("capability")) {
            return "SELECT region, SUM(data_mb) AS data_mb, SUM(voice_minutes) AS voice_minutes FROM usage GROUP BY region ORDER BY data_mb DESC";
        }

        // Treemap market composition
        if (q.contains("treemap") || q.contains("market composition")) {
            return "SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region ORDER BY amount DESC";
        }

        // Candlestick bandwidth volatility
        if (q.contains("candlestick") || q.contains("ohlc") || q.contains("volatility")) {
            return "SELECT timestamp, data_mb, voice_minutes FROM usage ORDER BY timestamp LIMIT 15";
        }

        // Polar rose chart
        if (q.contains("polar") || q.contains("rose")) {
            return "SELECT tower, SUM(data_mb) AS data_mb FROM usage GROUP BY tower ORDER BY data_mb DESC LIMIT 8";
        }

        // Sankey flow
        if (q.contains("sankey") || q.contains("routing flow") || q.contains("traffic flow")) {
            return "SELECT tower, region, SUM(data_mb) AS data_mb FROM usage GROUP BY tower, region ORDER BY data_mb DESC LIMIT 8";
        }

        // Stacked Area
        if (q.contains("stacked area") || q.contains("4g vs 5g") || q.contains("trajectory")) {
            return "SELECT date, SUM(amount) AS amount FROM revenue GROUP BY date ORDER BY date";
        }

        // Stacked Bar traffic mix
        if (q.contains("stacked bar") || q.contains("traffic mix")) {
            return "SELECT region, SUM(data_mb) AS data_mb, SUM(voice_minutes) AS voice_minutes FROM usage GROUP BY region ORDER BY data_mb DESC";
        }

        // 1. Total Revenue
        if (q.contains("total revenue") || q.contains("how much revenue")) {
            return "SELECT SUM(amount) AS total_revenue FROM revenue";
        }

        // 2. Revenue Trend — PostgreSQL date arithmetic
        if (q.contains("revenue trend") || q.contains("daily revenue")) {
            if (q.contains("30 days") || q.contains("last month")) {
                return "SELECT date, SUM(amount) AS amount FROM revenue WHERE date >= CURRENT_DATE - INTERVAL '30 days' GROUP BY date ORDER BY date";
            }
            if (q.contains("7 days") || q.contains("week")) {
                return "SELECT date, SUM(amount) AS amount FROM revenue WHERE date >= CURRENT_DATE - INTERVAL '7 days' GROUP BY date ORDER BY date";
            }
            return "SELECT date, SUM(amount) AS amount FROM revenue GROUP BY date ORDER BY date";
        }

        // 3. Revenue by region
        if (q.contains("revenue by region") || q.contains("compare revenue")) {
            return "SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region ORDER BY amount DESC";
        }

        // 4. Subscriber distribution by plan
        if (q.contains("by plan") || q.contains("subscriber distribution") || q.contains("subscriber count by plan")) {
            return "SELECT plan, COUNT(*) AS count FROM subscriber GROUP BY plan ORDER BY count DESC";
        }

        // 5. Traffic heatmap
        if (q.contains("heatmap") || q.contains("traffic by tower") || q.contains("network traffic by tower")) {
            return "SELECT region, tower, SUM(data_mb) AS data_mb FROM usage GROUP BY region, tower ORDER BY data_mb DESC";
        }

        // 6. Subscriber by province/region (Geo map)
        if ((q.contains("by region") || q.contains("by province")) && q.contains("subscriber")) {
            return "SELECT region AS province, COUNT(*) AS count FROM subscriber GROUP BY region ORDER BY count DESC";
        }

        // 7. Inactive subscribers
        if (q.contains("inactive subscriber") || q.contains("inactive user") || q.contains("show all inactive")) {
            return "SELECT msisdn, region, plan, recharge_amount, signup_date FROM subscriber WHERE status = 'Inactive'";
        }

        // 8. Active subscribers
        if (q.contains("active subscriber") || q.contains("active user")) {
            return "SELECT COUNT(*) AS active_subscribers FROM subscriber WHERE status = 'Active'";
        }

        // 9. Network usage on map / by region
        if (q.contains("usage on map") || q.contains("network usage by region") || q.contains("usage by region") || q.contains("display network usage")) {
            return "SELECT region, SUM(data_mb) AS data_mb, SUM(voice_minutes) AS voice_minutes FROM usage GROUP BY region ORDER BY data_mb DESC";
        }

        // 10. Top subscribers by recharge
        if (q.contains("top") && q.contains("subscriber") && (q.contains("recharge") || q.contains("amount"))) {
            return "SELECT msisdn, region, recharge_amount FROM subscriber ORDER BY recharge_amount DESC LIMIT 10";
        }

        // 11. Compare data usage by region
        if (q.contains("compare data usage") || q.contains("data usage by region")) {
            return "SELECT region, SUM(data_mb) AS data_mb FROM usage GROUP BY region ORDER BY data_mb DESC";
        }

        // 12. Revenue by category
        if (q.contains("revenue by category") || q.contains("sales by category") || (q.contains("revenue") && q.contains("category"))) {
            return "SELECT category, SUM(amount) AS amount FROM revenue GROUP BY category ORDER BY amount DESC";
        }

        // 13. Subscribers by status
        if ((q.contains("subscriber") || q.contains("user") || q.contains("customer")) && q.contains("by status")) {
            return "SELECT status, COUNT(*) AS count FROM subscriber GROUP BY status ORDER BY count DESC";
        }

        // 14. Voice minutes by region or tower
        if (q.contains("voice") && (q.contains("by region") || q.contains("region"))) {
            return "SELECT region, SUM(voice_minutes) AS voice_minutes FROM usage GROUP BY region ORDER BY voice_minutes DESC";
        }

        // 15. Generic table/list requests for core tables
        if ((q.contains("revenue") && (q.contains("table") || q.contains("list") || q.contains("all") || q.contains("records")))
                && !q.contains("by region") && !q.contains("by category") && !q.contains("trend")) {
            return "SELECT date, region, category, amount FROM revenue ORDER BY date DESC LIMIT 100";
        }
        if ((q.contains("usage") || q.contains("tower")) && (q.contains("table") || q.contains("list") || q.contains("all") || q.contains("records"))) {
            return "SELECT tower, region, data_mb, voice_minutes, timestamp FROM usage ORDER BY data_mb DESC LIMIT 100";
        }
        if (q.contains("kpi") || q.contains("sla")) {
            return "SELECT kpi_name, category, metric_value, target_value, unit, status FROM telecom_kpis ORDER BY kpi_name";
        }

        // Heuristics fallback for custom tables
        String tenantId = com.telemind.analytics.security.TenantContext.getCurrentTenant();
        if (tenantId != null) {
            try {
                List<CustomDataset> datasets = customDatasetRepository.findByTenantId(tenantId);
                for (CustomDataset ds : datasets) {
                    String cleanName = ds.getTableName().toLowerCase();
                    if (q.contains(cleanName) || q.contains(cleanName.replace("_", " "))) {
                        String fullTableName = "ds_" + tenantId.replace("-", "_") + "_" + ds.getTableName();
                        String schemaJson = ds.getSchemaJson();
                        com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                        Map<String, String> columns = mapper.readValue(schemaJson, Map.class);

                        String dateCol = null;
                        String numCol = null;
                        String labelCol = null;
                        for (Map.Entry<String, String> entry : columns.entrySet()) {
                            String colName = entry.getKey();
                            String colType = entry.getValue();
                            if (colType.equals("DATE") && dateCol == null) {
                                dateCol = colName;
                            } else if ((colType.equals("NUMERIC") || colType.equals("INTEGER")) && numCol == null) {
                                numCol = colName;
                            } else if (colType.equals("VARCHAR(255)") && labelCol == null) {
                                labelCol = colName;
                            }
                        }

                        if (q.contains("trend") && dateCol != null && numCol != null) {
                            return "SELECT " + dateCol + ", SUM(" + numCol + ") AS " + numCol + " FROM " + fullTableName + " GROUP BY " + dateCol + " ORDER BY " + dateCol;
                        }
                        if ((q.contains("by") || q.contains("compare")) && labelCol != null && numCol != null) {
                            return "SELECT " + labelCol + ", SUM(" + numCol + ") AS " + numCol + " FROM " + fullTableName + " GROUP BY " + labelCol + " ORDER BY " + numCol + " DESC";
                        }
                        return "SELECT * FROM " + fullTableName + " LIMIT 50";
                    }
                }
            } catch (Exception e) {
                log.warn("Heuristic custom dataset matching failed", e);
            }
        }

        // Fallback
        log.warn("Heuristics could not match: '{}'. Using default subscriber query.", question);
        return "SELECT msisdn, region, plan, status, recharge_amount FROM subscriber ORDER BY recharge_amount DESC";
    }

    private void validateCustomDatasetReference(String question, String tenantId) {
        if (tenantId == null) return;
        String q = question.toLowerCase();
        boolean isSql = q.trim().startsWith("select") || q.trim().startsWith("with");

        List<CustomDataset> datasets = customDatasetRepository.findByTenantId(tenantId);
        java.util.Set<String> existingTables = new java.util.HashSet<>();
        String sanitizedTenant = tenantId.replace("-", "_").toLowerCase();
        for (CustomDataset ds : datasets) {
            String tbl = ds.getTableName().toLowerCase();
            existingTables.add(tbl);
            existingTables.add("ds_" + sanitizedTenant + "_" + tbl);
        }

        java.util.Set<String> standardTables = java.util.Set.of(
                "subscriber", "revenue", "usage", "telecom_kpis",
                "saved_queries", "dashboard_config", "custom_datasets", "users", "data_sources"
        );
        java.util.Set<String> noiseWords = java.util.Set.of(
                "select", "where", "dual", "the", "a", "an", "of", "for", "with", "by", "on", "in", "to", "and", "or", "my", "this", "our", "your"
        );

        // Extract CTE names if WITH clause is used
        java.util.Set<String> cteNames = new java.util.HashSet<>();
        java.util.regex.Matcher cteMatcher = java.util.regex.Pattern.compile("\\b(?:with|,)\\s*([a-zA-Z0-9_]+)\\s+as\\s*\\(").matcher(q);
        while (cteMatcher.find()) {
            cteNames.add(cteMatcher.group(1).toLowerCase());
        }

        // 1. Validate explicit table references after FROM / JOIN (or dataset/into in SQL)
        java.util.regex.Pattern pattern = java.util.regex.Pattern.compile(
            isSql
                ? "\\b(from|join|into)\\s+([a-zA-Z0-9_\\.]+)\\b"
                : "\\b(from|join|dataset)\\s+([a-zA-Z0-9_\\.]+)\\b"
        );
        java.util.regex.Matcher matcher = pattern.matcher(q);

        while (matcher.find()) {
            String tableName = matcher.group(2).toLowerCase();
            if (tableName.contains(".")) {
                tableName = tableName.substring(tableName.lastIndexOf('.') + 1);
            }
            if (tableName.endsWith(".csv") || tableName.endsWith(".xlsx")) {
                tableName = tableName.substring(0, tableName.lastIndexOf('.'));
            }
            if (standardTables.contains(tableName) || noiseWords.contains(tableName) || cteNames.contains(tableName)) {
                continue;
            }
            if (!existingTables.contains(tableName)) {
                throw new IllegalArgumentException("Dataset table '" + tableName + "' does not exist or has not been uploaded yet.");
            }
        }

        // 2. Check explicit file references (.csv / .xlsx)
        String[] words = q.split("\\s+");
        for (String word : words) {
            word = word.replaceAll("[^a-zA-Z0-9_\\.]", "");
            if (word.endsWith(".csv") || word.endsWith(".xlsx")) {
                String base = word.substring(0, word.lastIndexOf('.'));
                if (!existingTables.contains(base)) {
                    throw new IllegalArgumentException("Dataset '" + word + "' has not been uploaded yet.");
                }
            }
        }
    }

    private String resolveCustomDatasetTableNames(String sql, String tenantId) {
        if (tenantId == null || sql == null) return sql;
        List<CustomDataset> datasets = customDatasetRepository.findByTenantId(tenantId);
        if (datasets == null || datasets.isEmpty()) return sql;
        String sanitizedTenant = tenantId.replace("-", "_");
        String resolved = sql;
        for (CustomDataset ds : datasets) {
            String logical = ds.getTableName();
            if (logical == null || logical.isBlank()) continue;
            String physical = "ds_" + sanitizedTenant + "_" + logical;
            // Replace FROM/JOIN <logical> (when not already prefixed with ds_)
            resolved = resolved.replaceAll(
                    "(?i)\\b(from|join)\\s+" + java.util.regex.Pattern.quote(logical) + "\\b",
                    "$1 " + physical
            );
        }
        return resolved;
    }
}

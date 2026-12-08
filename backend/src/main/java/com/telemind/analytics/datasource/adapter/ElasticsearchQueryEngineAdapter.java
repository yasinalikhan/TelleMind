package com.telemind.analytics.datasource.adapter;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.security.CredentialEncryptionService;
import com.telemind.analytics.security.SqlValidatorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Elasticsearch REST adapter supporting index discovery, mapping introspection,
 * Query DSL JSON (_search), and Elasticsearch SQL (_sql).
 */
@Component
public class ElasticsearchQueryEngineAdapter implements QueryEngineAdapter {

    private static final Logger log = LoggerFactory.getLogger(ElasticsearchQueryEngineAdapter.class);

    private final CredentialEncryptionService encryptionService;
    private final SqlValidatorService sqlValidatorService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private final Map<String, AtomicBoolean> cancelledMap = new ConcurrentHashMap<>();

    public ElasticsearchQueryEngineAdapter(
            CredentialEncryptionService encryptionService,
            SqlValidatorService sqlValidatorService) {
        this.encryptionService = encryptionService;
        this.sqlValidatorService = sqlValidatorService;
    }

    @Override
    public boolean supports(String dbType) {
        return dbType != null && "ELASTICSEARCH".equalsIgnoreCase(dbType.trim());
    }

    @Override
    public Map<String, Object> testConnection(DataSourceConfig config) {
        long start = System.currentTimeMillis();
        try {
            JsonNode root = sendRequest(config, "GET", "/", null);
            long pingMs = System.currentTimeMillis() - start;
            String cluster = root.path("cluster_name").asText("elasticsearch");
            String version = root.path("version").path("number").asText("");
            return Map.of(
                    "success", true,
                    "message", "Elasticsearch cluster connected! (" + pingMs + " ms)",
                    "dbInfo", "Elasticsearch " + version + " (" + cluster + ")",
                    "pingMs", pingMs
            );
        } catch (Exception e) {
            log.warn("Elasticsearch test failed: {}", e.getMessage());
            return Map.of(
                    "success", false,
                    "message", "Connection failed: " + e.getMessage()
            );
        }
    }

    @Override
    public List<DatabaseInfo> listDatabases(DataSourceConfig config) {
        String activeDb = (config.getDatabaseName() != null && !config.getDatabaseName().isBlank())
                ? config.getDatabaseName()
                : "default";
        try {
            JsonNode info = sendRequest(config, "GET", "/", null);
            String clusterName = info.path("cluster_name").asText(activeDb);
            return List.of(new DatabaseInfo(clusterName, "ELASTICSEARCH", true));
        } catch (Exception e) {
            throw new RuntimeException("Failed to inspect Elasticsearch cluster: " + e.getMessage(), e);
        }
    }

    @Override
    public List<TableSummary> listTables(DataSourceConfig config, String databaseName) {
        List<TableSummary> indices = new ArrayList<>();
        try {
            JsonNode arr = sendRequest(config, "GET", "/_cat/indices?format=json&s=index:asc", null);
            for (JsonNode idx : arr) {
                String name = idx.path("index").asText();
                if (name.isBlank() || name.startsWith(".")) continue;
                String docsStr = idx.path("docs.count").asText("0");
                Long count = null;
                try {
                    count = Long.parseLong(docsStr);
                } catch (NumberFormatException ignored) {}
                indices.add(new TableSummary(name, "INDEX", databaseName != null ? databaseName : "cluster", count));
            }
        } catch (Exception e) {
            throw new RuntimeException("Failed to list Elasticsearch indices: " + e.getMessage(), e);
        }
        return indices;
    }

    @Override
    public TableSchemaDetail describeTable(DataSourceConfig config, String databaseName, String tableName) {
        try {
            JsonNode mappingRoot = sendRequest(config, "GET", "/" + tableName + "/_mapping", null);
            JsonNode props = mappingRoot.path(tableName).path("mappings").path("properties");
            if (props.isMissingNode() && mappingRoot.fields().hasNext()) {
                props = mappingRoot.fields().next().getValue().path("mappings").path("properties");
            }

            List<ColumnSchema> columns = new ArrayList<>();
            columns.add(new ColumnSchema("_id", "keyword", true, false, null, "Document ID"));
            extractMappingFields("", props, columns);

            Long rowCount = null;
            try {
                JsonNode countRoot = sendRequest(config, "GET", "/" + tableName + "/_count", null);
                if (countRoot.has("count")) {
                    rowCount = countRoot.path("count").asLong();
                }
            } catch (Exception ignored) {}

            String sampleQuery = "{\n  \"query\": { \"match_all\": {} },\n  \"size\": 50\n}";
            return new TableSchemaDetail(databaseName != null ? databaseName : "cluster", tableName, "INDEX", rowCount, columns, List.of(), sampleQuery);
        } catch (Exception e) {
            throw new RuntimeException("Failed to inspect Elasticsearch index '" + tableName + "': " + e.getMessage(), e);
        }
    }

    @Override
    public QueryExecutionResult executeQuery(
            DataSourceConfig config,
            String databaseName,
            String queryText,
            int page,
            int pageSize,
            String executionId) {
        sqlValidatorService.validateDataHubQuery(queryText, "ELASTICSEARCH", config.isReadOnly());

        int safePage = Math.max(0, page);
        int safePageSize = pageSize > 0 ? Math.min(pageSize, 500) : 50;
        String execId = (executionId != null && !executionId.isBlank()) ? executionId : UUID.randomUUID().toString();
        AtomicBoolean cancelled = new AtomicBoolean(false);
        cancelledMap.put(execId, cancelled);

        long start = System.currentTimeMillis();
        try {
            String trimmed = queryText.trim();
            List<String> columns = new ArrayList<>();
            List<Map<String, Object>> rows = new ArrayList<>();
            long totalRows = 0;

            if (trimmed.startsWith("{")) {
                String indexTarget = (databaseName != null && !databaseName.isBlank() && !databaseName.equals("default"))
                        ? databaseName
                        : "_all";
                JsonNode queryObj = objectMapper.readTree(trimmed);
                Map<String, Object> bodyMap = objectMapper.convertValue(queryObj, new com.fasterxml.jackson.core.type.TypeReference<>() {});
                bodyMap.putIfAbsent("from", safePage * safePageSize);
                bodyMap.putIfAbsent("size", safePageSize);
                String payload = objectMapper.writeValueAsString(bodyMap);

                JsonNode resp = sendRequest(config, "POST", "/" + indexTarget + "/_search", payload);
                if (cancelled.get()) throw new RuntimeException("Query execution cancelled.");

                JsonNode hitsNode = resp.path("hits");
                totalRows = hitsNode.path("total").path("value").asLong(0);
                Set<String> colSet = new LinkedHashSet<>();
                colSet.add("_index");
                colSet.add("_id");
                colSet.add("_score");

                for (JsonNode hit : hitsNode.path("hits")) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("_index", hit.path("_index").asText());
                    row.put("_id", hit.path("_id").asText());
                    row.put("_score", hit.path("_score").isNull() ? null : hit.path("_score").asDouble());
                    JsonNode src = hit.path("_source");
                    Iterator<Map.Entry<String, JsonNode>> fields = src.fields();
                    while (fields.hasNext()) {
                        Map.Entry<String, JsonNode> f = fields.next();
                        colSet.add(f.getKey());
                        row.put(f.getKey(), jsonVal(f.getValue()));
                    }
                    rows.add(row);
                }
                columns.addAll(colSet);
            } else {
                // Elasticsearch SQL endpoint
                String payload = objectMapper.writeValueAsString(Map.of(
                        "query", trimmed.replaceAll(";+\\s*$", ""),
                        "fetch_size", safePageSize
                ));
                JsonNode resp = sendRequest(config, "POST", "/_sql?format=json", payload);
                if (cancelled.get()) throw new RuntimeException("Query execution cancelled.");

                for (JsonNode col : resp.path("columns")) {
                    columns.add(col.path("name").asText());
                }
                for (JsonNode arrRow : resp.path("rows")) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 0; i < columns.size(); i++) {
                        row.put(columns.get(i), jsonVal(arrRow.path(i)));
                    }
                    rows.add(row);
                }
                totalRows = rows.size();
            }

            long duration = System.currentTimeMillis() - start;
            boolean hasMore = ((long) (safePage + 1) * safePageSize) < totalRows;
            return new QueryExecutionResult(
                    execId,
                    "ELASTICSEARCH",
                    "ELASTICSEARCH",
                    databaseName,
                    columns,
                    rows,
                    rows.size(),
                    totalRows,
                    safePage,
                    safePageSize,
                    hasMore,
                    duration
            );
        } catch (Exception e) {
            throw new RuntimeException("Elasticsearch execution failed: " + e.getMessage(), e);
        } finally {
            cancelledMap.remove(execId);
        }
    }

    @Override
    public boolean cancelQuery(String executionId) {
        AtomicBoolean flag = cancelledMap.get(executionId);
        if (flag != null) {
            flag.set(true);
            return true;
        }
        return false;
    }

    private void extractMappingFields(String prefix, JsonNode properties, List<ColumnSchema> out) {
        if (properties == null || !properties.isObject()) return;
        Iterator<Map.Entry<String, JsonNode>> fields = properties.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> f = fields.next();
            String fieldName = prefix.isEmpty() ? f.getKey() : prefix + "." + f.getKey();
            JsonNode def = f.getValue();
            if (def.has("properties")) {
                extractMappingFields(fieldName, def.path("properties"), out);
            } else {
                String type = def.path("type").asText("object");
                out.add(new ColumnSchema(fieldName, type, false, true, null, null));
            }
        }
    }

    private JsonNode sendRequest(DataSourceConfig config, String method, String path, String jsonBody) throws Exception {
        String scheme = config.isSslEnabled() ? "https" : "http";
        int port = config.getPort() > 0 ? config.getPort() : 9200;
        String baseUrl = String.format("%s://%s:%d%s", scheme, config.getHost(), port, path);

        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json");

        if (config.getUsername() != null && !config.getUsername().isBlank()) {
            String pass = encryptionService.decrypt(config.getPassword());
            String creds = Base64.getEncoder().encodeToString(
                    (config.getUsername() + ":" + (pass != null ? pass : "")).getBytes(StandardCharsets.UTF_8));
            builder.header("Authorization", "Basic " + creds);
        }

        if ("POST".equalsIgnoreCase(method)) {
            builder.POST(HttpRequest.BodyPublishers.ofString(jsonBody != null ? jsonBody : "{}"));
        } else {
            builder.GET();
        }

        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() >= 400) {
            throw new RuntimeException("HTTP " + resp.statusCode() + ": " + resp.body());
        }
        return objectMapper.readTree(resp.body());
    }

    private Object jsonVal(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        if (node.isNumber()) return node.numberValue();
        if (node.isBoolean()) return node.booleanValue();
        if (node.isTextual()) return node.textValue();
        return node.toString();
    }
}

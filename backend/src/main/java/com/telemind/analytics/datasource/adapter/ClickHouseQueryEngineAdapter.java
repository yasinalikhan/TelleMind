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
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * ClickHouse HTTP JSONCompact adapter supporting databases, tables,
 * column/sorting-key introspection, and query execution with cancellation.
 */
@Component
public class ClickHouseQueryEngineAdapter implements QueryEngineAdapter {

    private static final Logger log = LoggerFactory.getLogger(ClickHouseQueryEngineAdapter.class);

    private final CredentialEncryptionService encryptionService;
    private final SqlValidatorService sqlValidatorService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private final Map<String, AtomicBoolean> cancelledMap = new ConcurrentHashMap<>();

    public ClickHouseQueryEngineAdapter(
            CredentialEncryptionService encryptionService,
            SqlValidatorService sqlValidatorService) {
        this.encryptionService = encryptionService;
        this.sqlValidatorService = sqlValidatorService;
    }

    @Override
    public boolean supports(String dbType) {
        return dbType != null && "CLICKHOUSE".equalsIgnoreCase(dbType.trim());
    }

    @Override
    public Map<String, Object> testConnection(DataSourceConfig config) {
        long start = System.currentTimeMillis();
        try {
            JsonNode root = runClickHouseSql(config, config.getDatabaseName(), "SELECT version() AS version", null);
            long pingMs = System.currentTimeMillis() - start;
            String version = root.path("data").path(0).path(0).asText("ClickHouse");
            return Map.of(
                    "success", true,
                    "message", "ClickHouse HTTP connection verified! (" + pingMs + " ms)",
                    "dbInfo", "ClickHouse " + version,
                    "pingMs", pingMs
            );
        } catch (Exception e) {
            log.warn("ClickHouse test failed: {}", e.getMessage());
            return Map.of(
                    "success", false,
                    "message", "Connection failed: " + e.getMessage()
            );
        }
    }

    @Override
    public List<DatabaseInfo> listDatabases(DataSourceConfig config) {
        List<DatabaseInfo> dbs = new ArrayList<>();
        try {
            JsonNode root = runClickHouseSql(config, null, "SHOW DATABASES", null);
            for (JsonNode row : root.path("data")) {
                String name = row.path(0).asText();
                if (!name.isBlank() && !"INFORMATION_SCHEMA".equalsIgnoreCase(name) && !"information_schema".equals(name)) {
                    dbs.add(new DatabaseInfo(name, "CLICKHOUSE", name.equalsIgnoreCase(config.getDatabaseName())));
                }
            }
        } catch (Exception e) {
            throw new RuntimeException("Failed to list ClickHouse databases: " + e.getMessage(), e);
        }
        return dbs;
    }

    @Override
    public List<TableSummary> listTables(DataSourceConfig config, String databaseName) {
        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : config.getDatabaseName();
        String safeDb = targetDb.replace("'", "''");
        String sql = "SELECT name, engine, total_rows FROM system.tables WHERE database = '" + safeDb + "' ORDER BY name";
        List<TableSummary> list = new ArrayList<>();
        try {
            JsonNode root = runClickHouseSql(config, targetDb, sql, null);
            for (JsonNode row : root.path("data")) {
                String name = row.path(0).asText();
                String engine = row.path(1).asText("TABLE");
                Long rows = row.path(2).isNull() ? null : row.path(2).asLong();
                String type = engine.toLowerCase(Locale.ROOT).contains("view") ? "VIEW" : "TABLE";
                list.add(new TableSummary(name, type, targetDb, rows));
            }
        } catch (Exception e) {
            throw new RuntimeException("Failed to list ClickHouse tables: " + e.getMessage(), e);
        }
        return list;
    }

    @Override
    public TableSchemaDetail describeTable(DataSourceConfig config, String databaseName, String tableName) {
        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : config.getDatabaseName();
        String safeDb = targetDb.replace("'", "''");
        String safeTbl = tableName.replace("'", "''");

        try {
            String colSql = "SELECT name, type, default_expression, comment, is_in_primary_key "
                    + "FROM system.columns WHERE database = '" + safeDb + "' AND table = '" + safeTbl + "'";
            JsonNode colRoot = runClickHouseSql(config, targetDb, colSql, null);

            List<ColumnSchema> columns = new ArrayList<>();
            List<String> pkCols = new ArrayList<>();
            for (JsonNode row : colRoot.path("data")) {
                String name = row.path(0).asText();
                String type = row.path(1).asText();
                String def = row.path(2).asText("");
                String comment = row.path(3).asText("");
                boolean pk = row.path(4).asInt(0) == 1;
                boolean nullable = type.startsWith("Nullable(");
                if (pk) pkCols.add(name);
                columns.add(new ColumnSchema(name, type, pk, nullable, def.isEmpty() ? null : def, comment.isEmpty() ? null : comment));
            }

            List<IndexInfo> indexes = pkCols.isEmpty()
                    ? List.of()
                    : List.of(new IndexInfo("PRIMARY_KEY", false, pkCols, "MERGE_TREE_PK"));

            Long rowCount = null;
            try {
                JsonNode cntRoot = runClickHouseSql(config, targetDb,
                        "SELECT total_rows FROM system.tables WHERE database = '" + safeDb + "' AND name = '" + safeTbl + "'", null);
                JsonNode val = cntRoot.path("data").path(0).path(0);
                if (!val.isMissingNode() && !val.isNull()) rowCount = val.asLong();
            } catch (Exception ignored) {}

            String sampleQuery = "SELECT * FROM `" + targetDb + "`.`" + tableName + "` LIMIT 50;";
            return new TableSchemaDetail(targetDb, tableName, "TABLE", rowCount, columns, indexes, sampleQuery);
        } catch (Exception e) {
            throw new RuntimeException("Failed to describe ClickHouse table: " + e.getMessage(), e);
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
        sqlValidatorService.validateDataHubQuery(queryText, "CLICKHOUSE", config.isReadOnly());

        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : config.getDatabaseName();
        int safePage = Math.max(0, page);
        int safePageSize = pageSize > 0 ? Math.min(pageSize, 1000) : 100;
        String execId = (executionId != null && !executionId.isBlank()) ? executionId : UUID.randomUUID().toString();
        AtomicBoolean cancelled = new AtomicBoolean(false);
        cancelledMap.put(execId, cancelled);

        long start = System.currentTimeMillis();
        try {
            String cleaned = queryText.trim().replaceAll(";+\\s*$", "");
            JsonNode root = runClickHouseSql(config, targetDb, cleaned, execId);
            if (cancelled.get()) {
                throw new RuntimeException("Query execution was cancelled.");
            }

            List<String> columns = new ArrayList<>();
            for (JsonNode m : root.path("meta")) {
                columns.add(m.path("name").asText());
            }

            JsonNode dataArr = root.path("data");
            int offset = safePage * safePageSize;
            List<Map<String, Object>> rows = new ArrayList<>();
            int totalInResponse = dataArr.size();
            int end = Math.min(totalInResponse, offset + safePageSize);
            for (int i = offset; i < end; i++) {
                JsonNode arrRow = dataArr.get(i);
                Map<String, Object> row = new LinkedHashMap<>();
                for (int c = 0; c < columns.size(); c++) {
                    row.put(columns.get(c), jsonVal(arrRow.path(c)));
                }
                rows.add(row);
            }

            long totalRows = root.has("rows_before_limit_at_least")
                    ? root.path("rows_before_limit_at_least").asLong(totalInResponse)
                    : totalInResponse;
            boolean hasMore = totalInResponse > end;
            long duration = System.currentTimeMillis() - start;

            return new QueryExecutionResult(
                    execId,
                    "CLICKHOUSE",
                    "CLICKHOUSE",
                    targetDb,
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
            throw new RuntimeException("ClickHouse query failed: " + e.getMessage(), e);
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

    private JsonNode runClickHouseSql(DataSourceConfig config, String databaseName, String sql, String queryId) throws Exception {
        String scheme = config.isSslEnabled() ? "https" : "http";
        int port = config.getPort() > 0 ? config.getPort() : 8123;
        String dbParam = (databaseName != null && !databaseName.isBlank())
                ? "&database=" + URLEncoder.encode(databaseName, StandardCharsets.UTF_8)
                : "";
        String qidParam = (queryId != null && !queryId.isBlank())
                ? "&query_id=" + URLEncoder.encode(queryId, StandardCharsets.UTF_8)
                : "";

        String fullUrl = String.format("%s://%s:%d/?default_format=JSONCompact%s%s",
                scheme, config.getHost(), port, dbParam, qidParam);

        String bodySql = sql.toUpperCase(Locale.ROOT).contains("FORMAT ") ? sql : sql + " FORMAT JSONCompact";

        HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                .uri(URI.create(fullUrl))
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.ofString(bodySql));

        if (config.getUsername() != null && !config.getUsername().isBlank()) {
            String pass = encryptionService.decrypt(config.getPassword());
            String creds = Base64.getEncoder().encodeToString(
                    (config.getUsername() + ":" + (pass != null ? pass : "")).getBytes(StandardCharsets.UTF_8));
            reqBuilder.header("Authorization", "Basic " + creds);
        }

        HttpResponse<String> resp = httpClient.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofString());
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

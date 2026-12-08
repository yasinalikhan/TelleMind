package com.telemind.analytics.datasource.adapter;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.security.CredentialEncryptionService;
import com.telemind.analytics.security.SqlValidatorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.sql.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * JDBC adapter supporting PostgreSQL, MySQL, Microsoft SQL Server, Trino,
 * Apache Hive, Apache Impala, Apache Spark SQL, and Generic JDBC sources.
 */
@Component
public class JdbcQueryEngineAdapter implements QueryEngineAdapter {

    private static final Logger log = LoggerFactory.getLogger(JdbcQueryEngineAdapter.class);

    private static final Set<String> SUPPORTED_TYPES = Set.of(
            "POSTGRESQL", "MYSQL", "MSSQL", "HIVE", "TRINO", "IMPALA", "SPARK_SQL", "GENERIC_JDBC"
    );

    private final CredentialEncryptionService encryptionService;
    private final SqlValidatorService sqlValidatorService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, Statement> activeStatements = new ConcurrentHashMap<>();

    public JdbcQueryEngineAdapter(
            CredentialEncryptionService encryptionService,
            SqlValidatorService sqlValidatorService) {
        this.encryptionService = encryptionService;
        this.sqlValidatorService = sqlValidatorService;
    }

    @Override
    public boolean supports(String dbType) {
        if (dbType == null) return true;
        return SUPPORTED_TYPES.contains(dbType.trim().toUpperCase(Locale.ROOT));
    }

    @Override
    public Map<String, Object> testConnection(DataSourceConfig config) {
        String url = resolveJdbcUrl(config, config.getDatabaseName());
        log.info("Testing JDBC connection: {} (Engine: {})", sanitizeUrl(url), config.getDbType());

        long start = System.currentTimeMillis();
        DriverManager.setLoginTimeout(5);
        try (Connection conn = openConnection(config, config.getDatabaseName())) {
            long pingMs = System.currentTimeMillis() - start;
            DatabaseMetaData meta = conn.getMetaData();
            String dbInfo = meta.getDatabaseProductName() + " " + meta.getDatabaseProductVersion();
            return Map.of(
                    "success", true,
                    "message", "Connection verified successfully! (" + pingMs + " ms)",
                    "dbInfo", dbInfo,
                    "pingMs", pingMs
            );
        } catch (SQLException e) {
            log.warn("JDBC connection test failed for {}: {}", sanitizeUrl(url), e.getMessage());
            return Map.of(
                    "success", false,
                    "message", "Connection failed: " + e.getMessage()
            );
        }
    }

    @Override
    public List<DatabaseInfo> listDatabases(DataSourceConfig config) {
        List<DatabaseInfo> dbs = new ArrayList<>();
        String activeDb = config.getDatabaseName();
        String engine = normalizeEngine(config.getDbType());

        try (Connection conn = openConnection(config, activeDb)) {
            DatabaseMetaData meta = conn.getMetaData();
            Set<String> seen = new LinkedHashSet<>();

            if ("POSTGRESQL".equals(engine)) {
                try (Statement st = conn.createStatement();
                     ResultSet rs = st.executeQuery("SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname")) {
                    while (rs.next()) {
                        seen.add(rs.getString(1));
                    }
                } catch (SQLException ignored) {
                    // Fallback to JDBC metadata
                }
            }

            if (seen.isEmpty()) {
                try (ResultSet rs = meta.getCatalogs()) {
                    while (rs.next()) {
                        String cat = rs.getString(1);
                        if (cat != null && !cat.isBlank()) seen.add(cat);
                    }
                } catch (SQLException ignored) {}
            }

            if (seen.isEmpty()) {
                try (ResultSet rs = meta.getSchemas()) {
                    while (rs.next()) {
                        String schema = rs.getString("TABLE_SCHEM");
                        if (schema != null && !schema.isBlank() && !isSystemSchema(schema)) {
                            seen.add(schema);
                        }
                    }
                } catch (SQLException ignored) {}
            }

            if (seen.isEmpty() && activeDb != null && !activeDb.isBlank()) {
                seen.add(activeDb);
            }

            for (String dbName : seen) {
                dbs.add(new DatabaseInfo(dbName, engine, dbName.equalsIgnoreCase(activeDb)));
            }
        } catch (SQLException e) {
            throw new RuntimeException("Failed to list databases: " + e.getMessage(), e);
        }
        return dbs;
    }

    @Override
    public List<TableSummary> listTables(DataSourceConfig config, String databaseName) {
        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : config.getDatabaseName();
        List<TableSummary> tables = new ArrayList<>();

        try (Connection conn = openConnection(config, targetDb)) {
            DatabaseMetaData meta = conn.getMetaData();
            String catalog = conn.getCatalog();
            String schemaPattern = resolveSchemaPattern(conn, config, targetDb);

            try (ResultSet rs = meta.getTables(catalog, schemaPattern, "%", new String[]{"TABLE", "VIEW"})) {
                while (rs.next()) {
                    String schema = rs.getString("TABLE_SCHEM");
                    if (isSystemSchema(schema)) continue;
                    String tableName = rs.getString("TABLE_NAME");
                    String tableType = rs.getString("TABLE_TYPE");
                    tables.add(new TableSummary(tableName, tableType != null ? tableType : "TABLE", schema, null));
                }
            }
        } catch (SQLException e) {
            throw new RuntimeException("Failed to list tables: " + e.getMessage(), e);
        }
        return tables;
    }

    @Override
    public TableSchemaDetail describeTable(DataSourceConfig config, String databaseName, String tableName) {
        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : config.getDatabaseName();
        String parsedSchema = null;
        String bareTable = tableName;
        if (tableName != null && tableName.contains(".")) {
            int dot = tableName.indexOf('.');
            parsedSchema = tableName.substring(0, dot);
            bareTable = tableName.substring(dot + 1);
        }

        try (Connection conn = openConnection(config, targetDb)) {
            DatabaseMetaData meta = conn.getMetaData();
            String catalog = conn.getCatalog();
            String schemaPattern = parsedSchema != null ? parsedSchema : resolveSchemaPattern(conn, config, targetDb);

            String tableType = "TABLE";
            try (ResultSet trs = meta.getTables(catalog, schemaPattern, bareTable, new String[]{"TABLE", "VIEW"})) {
                if (trs.next()) {
                    tableType = trs.getString("TABLE_TYPE");
                    if (schemaPattern == null) {
                        schemaPattern = trs.getString("TABLE_SCHEM");
                    }
                }
            }

            Set<String> pkColumns = new HashSet<>();
            try (ResultSet pkRs = meta.getPrimaryKeys(catalog, schemaPattern, bareTable)) {
                while (pkRs.next()) {
                    pkColumns.add(pkRs.getString("COLUMN_NAME"));
                }
            } catch (SQLException ignored) {}

            List<ColumnSchema> columns = new ArrayList<>();
            try (ResultSet colRs = meta.getColumns(catalog, schemaPattern, bareTable, "%")) {
                while (colRs.next()) {
                    String colName = colRs.getString("COLUMN_NAME");
                    String typeName = colRs.getString("TYPE_NAME");
                    int size = colRs.getInt("COLUMN_SIZE");
                    int digits = colRs.getInt("DECIMAL_DIGITS");
                    String formattedType = formatDataType(typeName, size, digits);
                    boolean nullable = colRs.getInt("NULLABLE") != DatabaseMetaData.columnNoNulls;
                    String defaultVal = colRs.getString("COLUMN_DEF");
                    String remarks = colRs.getString("REMARKS");
                    columns.add(new ColumnSchema(
                            colName,
                            formattedType,
                            pkColumns.contains(colName),
                            nullable,
                            defaultVal,
                            remarks
                    ));
                }
            }

            Map<String, IndexAccumulator> idxMap = new LinkedHashMap<>();
            try (ResultSet idxRs = meta.getIndexInfo(catalog, schemaPattern, bareTable, false, true)) {
                while (idxRs.next()) {
                    String idxName = idxRs.getString("INDEX_NAME");
                    String colName = idxRs.getString("COLUMN_NAME");
                    if (idxName == null || colName == null) continue;
                    boolean unique = !idxRs.getBoolean("NON_UNIQUE");
                    String type = idxRs.getShort("TYPE") == DatabaseMetaData.tableIndexClustered ? "CLUSTERED" : "BTREE";
                    idxMap.computeIfAbsent(idxName, k -> new IndexAccumulator(idxName, unique, type))
                            .columns.add(colName);
                }
            } catch (SQLException ignored) {}

            List<IndexInfo> indexes = idxMap.values().stream()
                    .map(acc -> new IndexInfo(acc.name, acc.unique, acc.columns, acc.type))
                    .toList();

            Long rowCount = fetchRowCountSafe(conn, schemaPattern, bareTable, config.getDbType());
            String sampleQuery = buildSampleSelect(config.getDbType(), schemaPattern, bareTable);

            return new TableSchemaDetail(targetDb, bareTable, tableType, rowCount, columns, indexes, sampleQuery);
        } catch (SQLException e) {
            throw new RuntimeException("Failed to describe table '" + tableName + "': " + e.getMessage(), e);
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
        sqlValidatorService.validateDataHubQuery(queryText, config.getDbType(), config.isReadOnly());

        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : config.getDatabaseName();
        int safePage = Math.max(0, page);
        int safePageSize = pageSize > 0 ? Math.min(pageSize, 1000) : 100;
        String execId = (executionId != null && !executionId.isBlank()) ? executionId : UUID.randomUUID().toString();

        String cleanedSql = queryText.trim().replaceAll(";+\\s*$", "");
        long start = System.currentTimeMillis();

        try (Connection conn = openConnection(config, targetDb)) {
            if (config.isReadOnly()) {
                try {
                    conn.setReadOnly(true);
                } catch (SQLException ignored) {}
            }

            try (Statement stmt = conn.createStatement()) {
                activeStatements.put(execId, stmt);
                stmt.setQueryTimeout(30);
                // Fetch enough rows up to (page + 1) * pageSize + 1 to detect hasMore cleanly across all dialects
                int offset = safePage * safePageSize;
                int maxToRead = offset + safePageSize + 1;
                if (maxToRead <= 100000) {
                    stmt.setMaxRows(maxToRead);
                }

                boolean hasResultSet = stmt.execute(cleanedSql);
                List<String> columns = new ArrayList<>();
                List<Map<String, Object>> pageRows = new ArrayList<>();
                boolean hasMore = false;
                long totalSeen = 0;

                if (hasResultSet) {
                    try (ResultSet rs = stmt.getResultSet()) {
                        ResultSetMetaData meta = rs.getMetaData();
                        int colCount = meta.getColumnCount();
                        for (int i = 1; i <= colCount; i++) {
                            columns.add(meta.getColumnLabel(i));
                        }

                        int idx = 0;
                        while (rs.next()) {
                            if (idx >= offset && pageRows.size() < safePageSize) {
                                Map<String, Object> row = new LinkedHashMap<>();
                                for (int i = 1; i <= colCount; i++) {
                                    Object val = rs.getObject(i);
                                    row.put(columns.get(i - 1), normalizeValue(val));
                                }
                                pageRows.add(row);
                            } else if (idx >= offset + safePageSize) {
                                hasMore = true;
                                break;
                            }
                            idx++;
                            totalSeen = idx;
                        }
                    }
                } else {
                    int updateCount = stmt.getUpdateCount();
                    columns.add("affected_rows");
                    pageRows.add(Map.of("affected_rows", updateCount));
                    totalSeen = 1;
                }

                long duration = System.currentTimeMillis() - start;
                long totalRowsEstimate = hasMore ? (long) (safePage + 1) * safePageSize + 1 : offset + pageRows.size();
                if (!hasMore && totalSeen == 0 && pageRows.isEmpty()) {
                    totalRowsEstimate = 0;
                }

                EngineDescriptor desc = EngineDescriptor.findById(config.getDbType());
                return new QueryExecutionResult(
                        execId,
                        desc.id(),
                        desc.queryLanguage(),
                        targetDb,
                        columns,
                        pageRows,
                        pageRows.size(),
                        totalRowsEstimate,
                        safePage,
                        safePageSize,
                        hasMore,
                        duration
                );
            }
        } catch (SQLException e) {
            throw new RuntimeException("Query execution failed: " + e.getMessage(), e);
        } finally {
            activeStatements.remove(execId);
        }
    }

    @Override
    public boolean cancelQuery(String executionId) {
        Statement stmt = activeStatements.get(executionId);
        if (stmt != null) {
            try {
                stmt.cancel();
                return true;
            } catch (SQLException e) {
                log.warn("Failed to cancel statement {}: {}", executionId, e.getMessage());
            }
        }
        return false;
    }

    public String resolveJdbcUrl(DataSourceConfig config, String databaseOverride) {
        String dbName = (databaseOverride != null && !databaseOverride.isBlank())
                ? databaseOverride
                : config.getDatabaseName();

        if (config.getJdbcUrl() != null && !config.getJdbcUrl().isBlank()) {
            // If user provided a custom JDBC URL and didn't switch database, return it verbatim
            if (databaseOverride == null || databaseOverride.isBlank() || databaseOverride.equals(config.getDatabaseName())) {
                return config.getJdbcUrl();
            }
        }

        String type = normalizeEngine(config.getDbType());
        String host = config.getHost();
        int port = config.getPort();
        Map<String, String> extras = parseExtraParams(config.getExtraParams());

        String baseUrl = switch (type) {
            case "MYSQL" -> {
                int p = port > 0 ? port : 3306;
                if (config.isSslEnabled() || extras.containsKey("useSSL")) {
                    String ssl = config.isSslEnabled() ? "true" : extras.getOrDefault("useSSL", "false");
                    yield String.format("jdbc:mysql://%s:%d/%s?connectTimeout=5000&socketTimeout=5000&useSSL=%s",
                            host, p, dbName, ssl);
                }
                yield String.format("jdbc:mysql://%s:%d/%s?connectTimeout=5000&socketTimeout=5000",
                        host, p, dbName);
            }
            case "POSTGRESQL" -> {
                int p = port > 0 ? port : 5432;
                StringBuilder sb = new StringBuilder(String.format("jdbc:postgresql://%s:%d/%s?loginTimeout=5&connectTimeout=5",
                        host, p, dbName));
                if (config.isSslEnabled()) {
                    sb.append("&sslmode=").append(extras.getOrDefault("sslmode", "require"));
                }
                yield sb.toString();
            }
            case "MSSQL" -> {
                int p = port > 0 ? port : 1433;
                String encrypt = config.isSslEnabled() ? "true" : extras.getOrDefault("encrypt", "false");
                String trust = extras.getOrDefault("trustServerCertificate", "true");
                yield String.format("jdbc:sqlserver://%s:%d;databaseName=%s;encrypt=%s;trustServerCertificate=%s;loginTimeout=5;",
                        host, p, dbName, encrypt, trust);
            }
            case "TRINO" -> {
                int p = port > 0 ? port : 8080;
                String catalog = extras.getOrDefault("catalog", dbName);
                String schema = extras.get("schema");
                String path = (schema != null && !schema.isBlank()) ? catalog + "/" + schema : catalog;
                yield String.format("jdbc:trino://%s:%d/%s%s",
                        host, p, path, config.isSslEnabled() ? "?SSL=true" : "");
            }
            case "HIVE" -> {
                int p = port > 0 ? port : 10000;
                yield String.format("jdbc:hive2://%s:%d/%s", host, p, dbName);
            }
            case "IMPALA" -> {
                int p = port > 0 ? port : 21050;
                yield String.format("jdbc:impala://%s:%d/%s", host, p, dbName);
            }
            case "SPARK_SQL" -> {
                int p = port > 0 ? port : 10001;
                yield String.format("jdbc:hive2://%s:%d/%s", host, p, dbName);
            }
            default -> {
                if (config.getJdbcUrl() != null && !config.getJdbcUrl().isBlank()) {
                    yield config.getJdbcUrl();
                }
                int p = port > 0 ? port : 5432;
                yield String.format("jdbc:postgresql://%s:%d/%s", host, p, dbName);
            }
        };

        return baseUrl;
    }

    private Connection openConnection(DataSourceConfig config, String databaseOverride) throws SQLException {
        String url = resolveJdbcUrl(config, databaseOverride);
        String decryptedPassword = encryptionService.decrypt(config.getPassword());

        try {
            return DriverManager.getConnection(url, config.getUsername(), decryptedPassword);
        } catch (SQLException e) {
            if (e.getMessage() != null && e.getMessage().contains("No suitable driver found")) {
                String engine = normalizeEngine(config.getDbType());
                throw new SQLException("JDBC driver for " + engine + " is not loaded on this server (" + sanitizeUrl(url) + "). Provide a compatible JDBC driver JAR or check the JDBC URL.", e);
            }
            throw e;
        }
    }

    private String resolveSchemaPattern(Connection conn, DataSourceConfig config, String targetDb) {
        String engine = normalizeEngine(config.getDbType());
        if ("MYSQL".equals(engine) || "HIVE".equals(engine) || "IMPALA".equals(engine) || "SPARK_SQL".equals(engine)) {
            return null;
        }
        try {
            String schema = conn.getSchema();
            if (schema != null && !schema.isBlank()) return schema;
        } catch (SQLException ignored) {}
        if ("POSTGRESQL".equals(engine)) return "public";
        return null;
    }

    private Long fetchRowCountSafe(Connection conn, String schema, String table, String dbType) {
        String qualified = (schema != null && !schema.isBlank())
                ? quoteIdent(schema, dbType) + "." + quoteIdent(table, dbType)
                : quoteIdent(table, dbType);
        String sql = "SELECT COUNT(*) FROM " + qualified;
        try (Statement st = conn.createStatement()) {
            st.setQueryTimeout(3);
            try (ResultSet rs = st.executeQuery(sql)) {
                if (rs.next()) {
                    return rs.getLong(1);
                }
            }
        } catch (SQLException ignored) {
            // Some views or large distributed engines may reject/timeout fast count
        }
        return null;
    }

    private String buildSampleSelect(String dbType, String schema, String table) {
        String engine = normalizeEngine(dbType);
        String qualified = (schema != null && !schema.isBlank() && !"public".equalsIgnoreCase(schema))
                ? quoteIdent(schema, dbType) + "." + quoteIdent(table, dbType)
                : quoteIdent(table, dbType);
        if ("MSSQL".equals(engine)) {
            return "SELECT TOP 50 * FROM " + qualified + ";";
        }
        return "SELECT * FROM " + qualified + " LIMIT 50;";
    }

    private String quoteIdent(String ident, String dbType) {
        if (ident == null) return "";
        String engine = normalizeEngine(dbType);
        if ("MYSQL".equals(engine) || "HIVE".equals(engine) || "SPARK_SQL".equals(engine)) {
            return "`" + ident.replace("`", "") + "`";
        }
        if ("MSSQL".equals(engine)) {
            return "[" + ident.replace("]", "") + "]";
        }
        // Keep unquoted if clean simple identifier so case-insensitive DBs (H2/PG) work seamlessly
        if (ident.matches("[a-zA-Z_][a-zA-Z0-9_]*")) {
            return ident;
        }
        return "\"" + ident.replace("\"", "") + "\"";
    }

    private String formatDataType(String typeName, int size, int digits) {
        if (typeName == null) return "UNKNOWN";
        String upper = typeName.toUpperCase(Locale.ROOT);
        if ((upper.contains("CHAR") || upper.contains("TEXT") && size > 0 && size < 65535) && size > 0) {
            return typeName + "(" + size + ")";
        }
        if ((upper.contains("DECIMAL") || upper.contains("NUMERIC")) && size > 0) {
            return typeName + "(" + size + "," + Math.max(0, digits) + ")";
        }
        return typeName;
    }

    private boolean isSystemSchema(String schema) {
        if (schema == null) return false;
        String lower = schema.toLowerCase(Locale.ROOT);
        return lower.equals("information_schema")
                || lower.equals("pg_catalog")
                || lower.equals("pg_toast")
                || lower.equals("sys")
                || lower.equals("performance_schema")
                || lower.equals("mysql");
    }

    private Object normalizeValue(Object val) {
        if (val == null) return null;
        if (val instanceof Number || val instanceof Boolean || val instanceof String) return val;
        return String.valueOf(val);
    }

    private String normalizeEngine(String dbType) {
        return dbType != null ? dbType.trim().toUpperCase(Locale.ROOT) : "POSTGRESQL";
    }

    private Map<String, String> parseExtraParams(String extraParams) {
        if (extraParams == null || extraParams.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(extraParams, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private String sanitizeUrl(String url) {
        return url != null ? url.replaceAll("(?i)(password|pwd)=[^;&]+", "$1=***") : "";
    }

    private static class IndexAccumulator {
        final String name;
        final boolean unique;
        final String type;
        final List<String> columns = new ArrayList<>();

        IndexAccumulator(String name, boolean unique, String type) {
            this.name = name;
            this.unique = unique;
            this.type = type;
        }
    }
}

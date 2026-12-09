package com.telemind.analytics.datasource;

import com.telemind.analytics.datasource.adapter.JdbcQueryEngineAdapter;
import com.telemind.analytics.datasource.adapter.QueryEngineAdapter;
import com.telemind.analytics.model.CustomDataset;
import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.repository.CustomDatasetRepository;
import com.telemind.analytics.repository.DataSourceConfigRepository;
import com.telemind.analytics.security.CredentialEncryptionService;
import com.telemind.analytics.security.SqlValidatorService;
import com.telemind.analytics.security.TenantContext;
import com.telemind.analytics.semantic.InMemoryOlapEngine;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.sql.*;
import java.time.LocalDateTime;
import java.util.*;

@Service
public class DataSourceManagerService {

    private static final Logger log = LoggerFactory.getLogger(DataSourceManagerService.class);

    private final DataSourceConfigRepository repository;
    private final SqlValidatorService sqlValidatorService;
    private final InMemoryOlapEngine inMemoryOlapEngine;
    private final CustomDatasetRepository customDatasetRepository;
    private final CredentialEncryptionService encryptionService;
    private final List<QueryEngineAdapter> adapters;
    private final JdbcQueryEngineAdapter jdbcAdapter;

    public DataSourceManagerService(
            DataSourceConfigRepository repository,
            SqlValidatorService sqlValidatorService,
            InMemoryOlapEngine inMemoryOlapEngine,
            CustomDatasetRepository customDatasetRepository) {
        this.repository = repository;
        this.sqlValidatorService = sqlValidatorService;
        this.inMemoryOlapEngine = inMemoryOlapEngine;
        this.customDatasetRepository = customDatasetRepository;
        this.encryptionService = new CredentialEncryptionService("telemind-fallback-dev-key");
        this.jdbcAdapter = new JdbcQueryEngineAdapter(this.encryptionService, sqlValidatorService);
        this.adapters = List.of(this.jdbcAdapter);
    }

    @Autowired
    public DataSourceManagerService(
            DataSourceConfigRepository repository,
            SqlValidatorService sqlValidatorService,
            InMemoryOlapEngine inMemoryOlapEngine,
            CustomDatasetRepository customDatasetRepository,
            CredentialEncryptionService encryptionService,
            List<QueryEngineAdapter> adapters,
            JdbcQueryEngineAdapter jdbcAdapter) {
        this.repository = repository;
        this.sqlValidatorService = sqlValidatorService;
        this.inMemoryOlapEngine = inMemoryOlapEngine;
        this.customDatasetRepository = customDatasetRepository;
        this.encryptionService = encryptionService;
        this.adapters = adapters;
        this.jdbcAdapter = jdbcAdapter;
    }

    public QueryEngineAdapter resolveAdapter(String dbType) {
        return adapters.stream()
                .filter(a -> a.supports(dbType))
                .findFirst()
                .orElse(jdbcAdapter);
    }

    public Map<String, Object> testConnection(DataSourceConfig config) {
        return resolveAdapter(config.getDbType()).testConnection(config);
    }

    public DataSourceConfig save(DataSourceConfig config) {
        String tenantId = TenantContext.getCurrentTenant();
        if (tenantId == null || tenantId.isBlank() || "tenant_default".equals(tenantId)) {
            tenantId = "tenant_1";
        }
        config.setId(null);
        config.setTenantId(truncate(tenantId, 50));

        normalizeFields(config);

        if (config.getPassword() != null && !config.getPassword().isBlank()) {
            config.setPassword(encryptionService.encrypt(config.getPassword()));
        }

        if ((config.getJdbcUrl() == null || config.getJdbcUrl().isBlank()) && jdbcAdapter.supports(config.getDbType())) {
            config.setJdbcUrl(truncate(resolveJdbcUrl(config), 500));
        } else if (config.getJdbcUrl() != null) {
            config.setJdbcUrl(truncate(config.getJdbcUrl().trim(), 500));
        }

        applyConnectionTestResult(config);
        LocalDateTime now = LocalDateTime.now();
        if (config.getCreatedAt() == null) {
            config.setCreatedAt(now);
        }
        config.setUpdatedAt(now);

        return repository.save(config);
    }

    public DataSourceConfig update(Long id, DataSourceConfig incoming) {
        DataSourceConfig existing = getByIdForCurrentTenant(id)
                .orElseThrow(() -> new IllegalArgumentException("DataSource not found: " + id));

        existing.setName(incoming.getName());
        existing.setDbType(incoming.getDbType());
        existing.setHost(incoming.getHost());
        existing.setPort(incoming.getPort());
        existing.setDatabaseName(incoming.getDatabaseName());
        existing.setUsername(incoming.getUsername());
        existing.setReadOnly(incoming.isReadOnly());
        existing.setSslEnabled(incoming.isSslEnabled());
        existing.setExtraParams(incoming.getExtraParams());

        normalizeFields(existing);

        if (incoming.getPassword() != null && !incoming.getPassword().isBlank()) {
            existing.setPassword(encryptionService.encrypt(incoming.getPassword()));
        }

        if (incoming.getJdbcUrl() != null && !incoming.getJdbcUrl().isBlank()) {
            existing.setJdbcUrl(truncate(incoming.getJdbcUrl().trim(), 500));
        } else if (jdbcAdapter.supports(existing.getDbType())) {
            existing.setJdbcUrl(truncate(jdbcAdapter.resolveJdbcUrl(existing, existing.getDatabaseName()), 500));
        }

        applyConnectionTestResult(existing);
        existing.setUpdatedAt(LocalDateTime.now());

        return repository.save(existing);
    }

    private void normalizeFields(DataSourceConfig config) {
        config.setName(truncate(nonBlankOrDefault(config.getName(), "Untitled Connection"), 100));
        config.setDbType(truncate(nonBlankOrDefault(config.getDbType(), "POSTGRESQL").toUpperCase(Locale.ROOT), 50));
        config.setHost(truncate(nonBlankOrDefault(config.getHost(), extractHostFromUrl(config.getJdbcUrl())), 255));
        if (config.getPort() <= 0) {
            config.setPort(5432);
        }
        config.setDatabaseName(truncate(nonBlankOrDefault(config.getDatabaseName(), "default"), 100));
        config.setUsername(truncate(config.getUsername() != null ? config.getUsername().trim() : "", 100));
    }

    private void applyConnectionTestResult(DataSourceConfig config) {
        config.setLastTestedAt(LocalDateTime.now());
        try {
            Map<String, Object> testResult = testConnection(config);
            if (Boolean.TRUE.equals(testResult.get("success"))) {
                config.setStatus("CONNECTED");
                if (testResult.get("dbInfo") != null) {
                    config.setEngineVersion(truncate(String.valueOf(testResult.get("dbInfo")), 150));
                }
            } else {
                config.setStatus("FAILED");
            }
        } catch (Exception e) {
            log.warn("Non-fatal error testing connection '{}' during save: {}", config.getName(), e.getMessage());
            config.setStatus("FAILED");
        }
    }

    private String nonBlankOrDefault(String value, String fallback) {
        return (value != null && !value.isBlank()) ? value.trim() : fallback;
    }

    private String extractHostFromUrl(String url) {
        if (url == null || url.isBlank()) return "localhost";
        try {
            int idx = url.indexOf("://");
            String rest = idx >= 0 ? url.substring(idx + 3) : url;
            int atIdx = rest.indexOf('@');
            if (atIdx >= 0) rest = rest.substring(atIdx + 1);
            int slashIdx = rest.indexOf('/');
            if (slashIdx >= 0) rest = rest.substring(0, slashIdx);
            int colonIdx = rest.indexOf(':');
            if (colonIdx > 0) rest = rest.substring(0, colonIdx);
            return rest.isBlank() ? "custom-url" : rest;
        } catch (Exception e) {
            return "custom-url";
        }
    }

    private String truncate(String s, int maxLen) {
        if (s == null) return null;
        return s.length() > maxLen ? s.substring(0, maxLen) : s;
    }

    public List<DataSourceConfig> listForCurrentTenant() {
        String tenantId = TenantContext.getCurrentTenant();
        if (tenantId == null) tenantId = "tenant_1";
        return repository.findByTenantId(tenantId);
    }

    public Optional<DataSourceConfig> getByIdForCurrentTenant(Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        if (tenantId == null) tenantId = "tenant_1";
        return repository.findByIdAndTenantId(id, tenantId);
    }

    public void delete(Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        if (tenantId == null) tenantId = "tenant_1";
        repository.findByIdAndTenantId(id, tenantId).ifPresent(repository::delete);
    }

    public List<Map<String, Object>> introspectTables(Long id) {
        DataSourceConfig config = getByIdForCurrentTenant(id)
                .orElseThrow(() -> new IllegalArgumentException("DataSource not found"));

        QueryEngineAdapter adapter = resolveAdapter(config.getDbType());
        List<QueryEngineAdapter.TableSummary> summaries = adapter.listTables(config, config.getDatabaseName());
        List<Map<String, Object>> tables = new ArrayList<>();
        for (QueryEngineAdapter.TableSummary ts : summaries) {
            List<Map<String, String>> cols = new ArrayList<>();
            try {
                QueryEngineAdapter.TableSchemaDetail detail = adapter.describeTable(config, config.getDatabaseName(), ts.tableName());
                for (QueryEngineAdapter.ColumnSchema col : detail.columns()) {
                    cols.add(Map.of("name", col.name(), "type", col.dataType()));
                }
            } catch (Exception ignored) {}
            Map<String, Object> tableMeta = new HashMap<>();
            tableMeta.put("tableName", ts.tableName());
            tableMeta.put("tableType", ts.tableType());
            tableMeta.put("columns", cols);
            tables.add(tableMeta);
        }
        return tables;
    }

    public Map<String, Object> executeQuery(Long id, String sql, int maxRows) {
        DataSourceConfig config = getByIdForCurrentTenant(id)
                .orElseThrow(() -> new IllegalArgumentException("DataSource not found"));

        QueryEngineAdapter.QueryExecutionResult res = resolveAdapter(config.getDbType())
                .executeQuery(config, config.getDatabaseName(), sql, 0, maxRows > 0 ? Math.min(maxRows, 500) : 100, null);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("dataSourceName", config.getName());
        result.put("columns", res.columns());
        result.put("rows", res.rows());
        result.put("rowCount", res.rowCount());
        return result;
    }

    public Map<String, Object> syncTableToOlap(Long id, String tableName, int limit) {
        String tenantId = TenantContext.getCurrentTenant();
        if (tenantId == null) tenantId = "tenant_1";

        int safeLimit = limit > 0 ? Math.min(limit, 50000) : 5000;
        String query = "SELECT * FROM " + tableName + " LIMIT " + safeLimit;
        Map<String, Object> queryResult = executeQuery(id, query, safeLimit);

        @SuppressWarnings("unchecked")
        List<String> columns = (List<String>) queryResult.get("columns");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) queryResult.get("rows");

        List<List<String>> stringRows = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            List<String> rowList = new ArrayList<>();
            for (String col : columns) {
                Object val = r.get(col);
                rowList.add(val != null ? String.valueOf(val) : "");
            }
            stringRows.add(rowList);
        }

        // Ingest into in-memory OLAP engine
        inMemoryOlapEngine.ingestTable(tableName, columns, stringRows);

        // Also persist metadata in custom_datasets so it appears in datasets UI
        try {
            CustomDataset dataset = new CustomDataset();
            dataset.setTenantId(tenantId);
            dataset.setTableName(tableName.toLowerCase());
            dataset.setOriginalFilename("db_sync_" + tableName + ".csv");
            dataset.setRowCount(rows.size());
            dataset.setSchemaJson("{\"columns\": " + columns.size() + "}");
            customDatasetRepository.save(dataset);
        } catch (Exception e) {
            log.warn("Could not save dataset metadata for synced table: {}", e.getMessage());
        }

        return Map.of(
                "success", true,
                "tableName", tableName,
                "rowsSynced", rows.size(),
                "columns", columns,
                "message", "Successfully synced " + rows.size() + " records from '" + tableName + "' into TeleMind In-Memory OLAP Engine."
        );
    }

    public String resolveJdbcUrl(DataSourceConfig config) {
        return jdbcAdapter.resolveJdbcUrl(config, config.getDatabaseName());
    }
}

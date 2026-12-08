package com.telemind.analytics.datasource;

import com.telemind.analytics.datasource.adapter.EngineDescriptor;
import com.telemind.analytics.datasource.adapter.QueryEngineAdapter;
import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.model.QueryHistory;
import com.telemind.analytics.repository.QueryHistoryRepository;
import com.telemind.analytics.security.SqlValidatorService;
import com.telemind.analytics.security.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Orchestrates Apache Hue-style DataHub exploration, query execution,
 * cancellation, validation, history tracking, and multi-format export.
 */
@Service
public class DataHubService {

    private static final Logger log = LoggerFactory.getLogger(DataHubService.class);

    private final DataSourceManagerService dataSourceManagerService;
    private final QueryHistoryRepository historyRepository;
    private final SqlValidatorService sqlValidatorService;
    private final ResultExportService exportService;
    private final Map<String, QueryEngineAdapter> activeExecutions = new ConcurrentHashMap<>();

    public DataHubService(
            DataSourceManagerService dataSourceManagerService,
            QueryHistoryRepository historyRepository,
            SqlValidatorService sqlValidatorService,
            ResultExportService exportService) {
        this.dataSourceManagerService = dataSourceManagerService;
        this.historyRepository = historyRepository;
        this.sqlValidatorService = sqlValidatorService;
        this.exportService = exportService;
    }

    public List<QueryEngineAdapter.DatabaseInfo> listDatabases(Long connectionId) {
        DataSourceConfig cfg = requireConnection(connectionId);
        return dataSourceManagerService.resolveAdapter(cfg.getDbType()).listDatabases(cfg);
    }

    public List<QueryEngineAdapter.TableSummary> listTables(Long connectionId, String databaseName) {
        DataSourceConfig cfg = requireConnection(connectionId);
        return dataSourceManagerService.resolveAdapter(cfg.getDbType()).listTables(cfg, databaseName);
    }

    public QueryEngineAdapter.TableSchemaDetail describeTable(Long connectionId, String databaseName, String tableName) {
        DataSourceConfig cfg = requireConnection(connectionId);
        return dataSourceManagerService.resolveAdapter(cfg.getDbType()).describeTable(cfg, databaseName, tableName);
    }

    public QueryEngineAdapter.QueryExecutionResult previewTable(
            Long connectionId, String databaseName, String tableName, int page, int pageSize) {
        DataSourceConfig cfg = requireConnection(connectionId);
        QueryEngineAdapter adapter = dataSourceManagerService.resolveAdapter(cfg.getDbType());
        QueryEngineAdapter.TableSchemaDetail detail = adapter.describeTable(cfg, databaseName, tableName);
        String sampleQuery = detail.sampleQuery();
        return adapter.executeQuery(cfg, databaseName, sampleQuery, page, pageSize, UUID.randomUUID().toString());
    }

    public Map<String, Object> validateQuery(Long connectionId, String queryText) {
        DataSourceConfig cfg = requireConnection(connectionId);
        boolean enforceReadOnly = shouldEnforceReadOnly(cfg);
        EngineDescriptor desc = EngineDescriptor.findById(cfg.getDbType());
        try {
            sqlValidatorService.validateDataHubQuery(queryText, cfg.getDbType(), enforceReadOnly);
            return Map.of(
                    "valid", true,
                    "message", enforceReadOnly
                            ? "Valid read-only " + desc.queryLanguage() + " query."
                            : "Valid " + desc.queryLanguage() + " query.",
                    "queryLanguage", desc.queryLanguage(),
                    "readOnly", enforceReadOnly
            );
        } catch (Exception e) {
            return Map.of(
                    "valid", false,
                    "message", e.getMessage(),
                    "queryLanguage", desc.queryLanguage(),
                    "readOnly", enforceReadOnly
            );
        }
    }

    public QueryEngineAdapter.QueryExecutionResult executeQuery(
            Long connectionId,
            String databaseName,
            String queryText,
            int page,
            int pageSize,
            String executionId) {
        DataSourceConfig cfg = requireConnection(connectionId);
        boolean enforceReadOnly = shouldEnforceReadOnly(cfg);

        // Enforce permission-based read-only access
        DataSourceConfig effectiveCfg = cfg;
        if (enforceReadOnly && !cfg.isReadOnly()) {
            effectiveCfg = cloneWithReadOnly(cfg, true);
        }

        String execId = (executionId != null && !executionId.isBlank()) ? executionId : UUID.randomUUID().toString();
        String targetDb = (databaseName != null && !databaseName.isBlank()) ? databaseName : cfg.getDatabaseName();
        QueryEngineAdapter adapter = dataSourceManagerService.resolveAdapter(cfg.getDbType());
        activeExecutions.put(execId, adapter);

        long start = System.currentTimeMillis();
        try {
            QueryEngineAdapter.QueryExecutionResult res =
                    adapter.executeQuery(effectiveCfg, targetDb, queryText, page, pageSize, execId);
            saveHistory(cfg, targetDb, queryText, "SUCCESS", res.durationMs(), res.rowCount(), null);
            return res;
        } catch (Exception e) {
            long elapsed = System.currentTimeMillis() - start;
            String msg = e.getMessage() != null ? e.getMessage() : "Execution failed";
            String status = msg.toLowerCase(Locale.ROOT).contains("cancel") ? "CANCELLED" : "FAILED";
            saveHistory(cfg, targetDb, queryText, status, elapsed, 0, msg);
            throw e;
        } finally {
            activeExecutions.remove(execId);
        }
    }

    public boolean stopQuery(String executionId) {
        if (executionId == null || executionId.isBlank()) return false;
        QueryEngineAdapter adapter = activeExecutions.get(executionId);
        if (adapter != null) {
            return adapter.cancelQuery(executionId);
        }
        return false;
    }

    public byte[] exportResults(
            Long connectionId,
            String databaseName,
            String queryText,
            String format,
            String scope,
            List<String> clientColumns,
            List<Map<String, Object>> clientRows) {
        DataSourceConfig cfg = requireConnection(connectionId);
        String exportScope = scope != null ? scope.trim().toUpperCase(Locale.ROOT) : "PAGE";
        String title = cfg.getName() + (databaseName != null ? " (" + databaseName + ")" : "");

        if ("ALL".equals(exportScope) && queryText != null && !queryText.isBlank()) {
            boolean enforceReadOnly = shouldEnforceReadOnly(cfg);
            DataSourceConfig effectiveCfg = enforceReadOnly && !cfg.isReadOnly() ? cloneWithReadOnly(cfg, true) : cfg;
            QueryEngineAdapter.QueryExecutionResult allRes = dataSourceManagerService
                    .resolveAdapter(cfg.getDbType())
                    .executeQuery(effectiveCfg, databaseName, queryText, 0, 5000, UUID.randomUUID().toString());
            return exportService.export(format, title, allRes.columns(), allRes.rows());
        }

        return exportService.export(format, title, clientColumns, clientRows);
    }

    public List<QueryHistory> getHistory(Long connectionId, String status, String search) {
        String tenantId = currentTenant();
        List<QueryHistory> list = (connectionId != null)
                ? historyRepository.findTop100ByTenantIdAndConnectionIdOrderByExecutedAtDesc(tenantId, connectionId)
                : historyRepository.findTop200ByTenantIdOrderByExecutedAtDesc(tenantId);

        return list.stream()
                .filter(h -> status == null || status.isBlank() || "ALL".equalsIgnoreCase(status)
                        || status.equalsIgnoreCase(h.getStatus()))
                .filter(h -> search == null || search.isBlank()
                        || (h.getQueryText() != null && h.getQueryText().toLowerCase(Locale.ROOT).contains(search.toLowerCase(Locale.ROOT)))
                        || (h.getConnectionName() != null && h.getConnectionName().toLowerCase(Locale.ROOT).contains(search.toLowerCase(Locale.ROOT))))
                .toList();
    }

    public void deleteHistoryItem(Long id) {
        String tenantId = currentTenant();
        historyRepository.findByIdAndTenantId(id, tenantId).ifPresent(historyRepository::delete);
    }

    @Transactional
    public void clearHistory() {
        historyRepository.deleteByTenantId(currentTenant());
    }

    private DataSourceConfig requireConnection(Long connectionId) {
        return dataSourceManagerService.getByIdForCurrentTenant(connectionId)
                .orElseThrow(() -> new IllegalArgumentException("Connection not found: " + connectionId));
    }

    private boolean shouldEnforceReadOnly(DataSourceConfig cfg) {
        if (cfg.isReadOnly()) return true;
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getAuthorities() != null) {
            for (GrantedAuthority ga : auth.getAuthorities()) {
                if ("ROLE_VIEWER".equalsIgnoreCase(ga.getAuthority()) || "VIEWER".equalsIgnoreCase(ga.getAuthority())) {
                    return true;
                }
            }
        }
        return false;
    }

    private DataSourceConfig cloneWithReadOnly(DataSourceConfig src, boolean readOnly) {
        DataSourceConfig copy = new DataSourceConfig();
        copy.setId(src.getId());
        copy.setName(src.getName());
        copy.setDbType(src.getDbType());
        copy.setHost(src.getHost());
        copy.setPort(src.getPort());
        copy.setDatabaseName(src.getDatabaseName());
        copy.setUsername(src.getUsername());
        copy.setPassword(src.getPassword());
        copy.setJdbcUrl(src.getJdbcUrl());
        copy.setTenantId(src.getTenantId());
        copy.setSslEnabled(src.isSslEnabled());
        copy.setExtraParams(src.getExtraParams());
        copy.setReadOnly(readOnly);
        return copy;
    }

    private void saveHistory(
            DataSourceConfig cfg,
            String databaseName,
            String queryText,
            String status,
            long durationMs,
            int rowCount,
            String errorMessage) {
        try {
            QueryHistory h = new QueryHistory();
            h.setTenantId(currentTenant());
            h.setUsername(currentUsername());
            h.setConnectionId(cfg.getId());
            h.setConnectionName(cfg.getName());
            h.setEngineType(cfg.getDbType());
            h.setDatabaseName(databaseName);
            h.setQueryText(queryText);
            h.setStatus(status);
            h.setDurationMs(durationMs);
            h.setRowCount(rowCount);
            h.setErrorMessage(errorMessage);
            h.setExecutedAt(LocalDateTime.now());
            historyRepository.save(h);
        } catch (Exception e) {
            log.warn("Failed to persist query history entry: {}", e.getMessage());
        }
    }

    private String currentTenant() {
        String tenantId = TenantContext.getCurrentTenant();
        return (tenantId != null && !tenantId.isBlank()) ? tenantId : "tenant_1";
    }

    private String currentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getName() != null && !auth.getName().isBlank()) {
            return auth.getName();
        }
        return "anonymous";
    }
}

package com.telemind.analytics.datasource.adapter;

import com.telemind.analytics.model.DataSourceConfig;

import java.util.List;
import java.util.Map;

/**
 * Engine-specific adapter contract for DataHub Multi-Database Query Explorer.
 */
public interface QueryEngineAdapter {

    boolean supports(String dbType);

    Map<String, Object> testConnection(DataSourceConfig config);

    List<DatabaseInfo> listDatabases(DataSourceConfig config);

    List<TableSummary> listTables(DataSourceConfig config, String databaseName);

    TableSchemaDetail describeTable(DataSourceConfig config, String databaseName, String tableName);

    QueryExecutionResult executeQuery(
            DataSourceConfig config,
            String databaseName,
            String queryText,
            int page,
            int pageSize,
            String executionId
    );

    default boolean cancelQuery(String executionId) {
        return false;
    }

    record DatabaseInfo(String name, String engine, boolean active) {}

    record TableSummary(String tableName, String tableType, String schemaName, Long rowCount) {}

    record ColumnSchema(
            String name,
            String dataType,
            boolean primaryKey,
            boolean nullable,
            String defaultValue,
            String comment
    ) {}

    record IndexInfo(String indexName, boolean unique, List<String> columns, String type) {}

    record TableSchemaDetail(
            String databaseName,
            String tableName,
            String tableType,
            Long rowCount,
            List<ColumnSchema> columns,
            List<IndexInfo> indexes,
            String sampleQuery
    ) {}

    record QueryExecutionResult(
            String executionId,
            String engineType,
            String queryLanguage,
            String databaseName,
            List<String> columns,
            List<Map<String, Object>> rows,
            int rowCount,
            long totalRows,
            int page,
            int pageSize,
            boolean hasMore,
            long durationMs
    ) {}
}

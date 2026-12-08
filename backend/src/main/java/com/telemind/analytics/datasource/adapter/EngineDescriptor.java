package com.telemind.analytics.datasource.adapter;

import java.util.List;
import java.util.Map;

/**
 * Catalog of all supported DataHub database & query engines.
 */
public record EngineDescriptor(
        String id,
        String displayName,
        int defaultPort,
        String queryLanguage,
        String category,
        String sampleQuery,
        List<String> extraParamKeys,
        boolean supportsSchemas,
        boolean supportsIndexes
) {
    public static final List<EngineDescriptor> SUPPORTED_ENGINES = List.of(
            new EngineDescriptor("POSTGRESQL", "PostgreSQL", 5432, "SQL", "Relational",
                    "SELECT table_schema, table_name FROM information_schema.tables LIMIT 50;",
                    List.of("sslmode", "currentSchema", "connectTimeout"), true, true),
            new EngineDescriptor("MYSQL", "MySQL", 3306, "SQL", "Relational",
                    "SHOW TABLES;",
                    List.of("useSSL", "serverTimezone", "allowPublicKeyRetrieval"), false, true),
            new EngineDescriptor("MSSQL", "Microsoft SQL Server", 1433, "TSQL", "Relational",
                    "SELECT TOP 50 TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES;",
                    List.of("encrypt", "trustServerCertificate", "instanceName"), true, true),
            new EngineDescriptor("MONGODB", "MongoDB", 27017, "MONGODB", "NoSQL Document",
                    "db.subscribers.find({ \"status\": \"Active\" }).limit(50)",
                    List.of("authSource", "replicaSet", "tls"), false, true),
            new EngineDescriptor("HIVE", "Apache Hive", 10000, "HIVEQL", "Data Lake / Hadoop",
                    "SHOW TABLES;",
                    List.of("transportMode", "httpPath", "principal"), true, false),
            new EngineDescriptor("TRINO", "Trino", 8080, "TRINO", "Distributed SQL",
                    "SHOW SCHEMAS;",
                    List.of("catalog", "schema", "SSL"), true, false),
            new EngineDescriptor("IMPALA", "Apache Impala", 21050, "IMPALA", "MPP SQL",
                    "SHOW TABLES;",
                    List.of("AuthMech", "SSL"), true, false),
            new EngineDescriptor("SPARK_SQL", "Apache Spark SQL", 10001, "SPARK_SQL", "Big Data SQL",
                    "SHOW TABLES;",
                    List.of("transportMode", "httpPath"), true, false),
            new EngineDescriptor("CLICKHOUSE", "ClickHouse", 8123, "CLICKHOUSE", "Columnar OLAP",
                    "SELECT database, name, engine, total_rows FROM system.tables LIMIT 50;",
                    List.of("compress", "max_execution_time"), true, true),
            new EngineDescriptor("ELASTICSEARCH", "Elasticsearch", 9200, "ELASTICSEARCH", "Search & Analytics",
                    "{\n  \"query\": { \"match_all\": {} },\n  \"size\": 25\n}",
                    List.of("apiKey", "indexPattern", "useSqlEndpoint"), false, false),
            new EngineDescriptor("GENERIC_JDBC", "Generic JDBC", 5432, "SQL", "Custom JDBC",
                    "SELECT 1;",
                    List.of("driverClassName"), true, true)
    );

    public static EngineDescriptor findById(String id) {
        if (id == null) return SUPPORTED_ENGINES.get(0);
        String upper = id.trim().toUpperCase();
        return SUPPORTED_ENGINES.stream()
                .filter(e -> e.id().equals(upper))
                .findFirst()
                .orElse(SUPPORTED_ENGINES.get(SUPPORTED_ENGINES.size() - 1));
    }

    public static Map<String, Object> toMap(EngineDescriptor d) {
        return Map.of(
                "id", d.id(),
                "displayName", d.displayName(),
                "defaultPort", d.defaultPort(),
                "queryLanguage", d.queryLanguage(),
                "category", d.category(),
                "sampleQuery", d.sampleQuery(),
                "extraParamKeys", d.extraParamKeys(),
                "supportsSchemas", d.supportsSchemas(),
                "supportsIndexes", d.supportsIndexes()
        );
    }
}

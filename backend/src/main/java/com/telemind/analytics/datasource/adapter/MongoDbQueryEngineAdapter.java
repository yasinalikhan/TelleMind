package com.telemind.analytics.datasource.adapter;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mongodb.ConnectionString;
import com.mongodb.MongoClientSettings;
import com.mongodb.client.*;
import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.security.CredentialEncryptionService;
import com.telemind.analytics.security.SqlValidatorService;
import org.bson.BsonArray;
import org.bson.BsonValue;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native MongoDB adapter supporting databases, collections, schema inference,
 * indexes, find queries, and aggregation pipelines.
 */
@Component
public class MongoDbQueryEngineAdapter implements QueryEngineAdapter {

    private static final Logger log = LoggerFactory.getLogger(MongoDbQueryEngineAdapter.class);

    private static final Pattern MONGO_METHOD_PATTERN = Pattern.compile(
            "^db\\.([a-zA-Z0-9_.-]+)\\.(find|aggregate|countDocuments|count)\\s*\\(([\\s\\S]*)\\)\\s*(.*)$"
    );

    private final CredentialEncryptionService encryptionService;
    private final SqlValidatorService sqlValidatorService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, AtomicBoolean> cancelledExecutions = new ConcurrentHashMap<>();

    public MongoDbQueryEngineAdapter(
            CredentialEncryptionService encryptionService,
            SqlValidatorService sqlValidatorService) {
        this.encryptionService = encryptionService;
        this.sqlValidatorService = sqlValidatorService;
    }

    @Override
    public boolean supports(String dbType) {
        return dbType != null && "MONGODB".equalsIgnoreCase(dbType.trim());
    }

    @Override
    public Map<String, Object> testConnection(DataSourceConfig config) {
        long start = System.currentTimeMillis();
        try (MongoClient client = createClient(config)) {
            Document ping = client.getDatabase(resolveDbName(config, null)).runCommand(new Document("ping", 1));
            Document buildInfo = client.getDatabase("admin").runCommand(new Document("buildInfo", 1));
            long pingMs = System.currentTimeMillis() - start;
            String version = buildInfo.getString("version");
            return Map.of(
                    "success", true,
                    "message", "MongoDB connection verified! (" + pingMs + " ms)",
                    "dbInfo", "MongoDB " + (version != null ? version : ping.toJson()),
                    "pingMs", pingMs
            );
        } catch (Exception e) {
            log.warn("MongoDB connection test failed: {}", e.getMessage());
            return Map.of(
                    "success", false,
                    "message", "Connection failed: " + e.getMessage()
            );
        }
    }

    @Override
    public List<DatabaseInfo> listDatabases(DataSourceConfig config) {
        String activeDb = config.getDatabaseName();
        List<DatabaseInfo> result = new ArrayList<>();
        try (MongoClient client = createClient(config)) {
            for (String name : client.listDatabaseNames()) {
                result.add(new DatabaseInfo(name, "MONGODB", name.equalsIgnoreCase(activeDb)));
            }
        } catch (Exception e) {
            throw new RuntimeException("Failed to list MongoDB databases: " + e.getMessage(), e);
        }
        return result;
    }

    @Override
    public List<TableSummary> listTables(DataSourceConfig config, String databaseName) {
        String targetDb = resolveDbName(config, databaseName);
        List<TableSummary> collections = new ArrayList<>();
        try (MongoClient client = createClient(config)) {
            MongoDatabase db = client.getDatabase(targetDb);
            for (Document colDoc : db.listCollections()) {
                String name = colDoc.getString("name");
                if (name == null || name.startsWith("system.")) continue;
                String type = colDoc.getString("type");
                String tableType = "view".equalsIgnoreCase(type) ? "VIEW" : "COLLECTION";
                Long count = null;
                if ("COLLECTION".equals(tableType)) {
                    try {
                        count = db.getCollection(name).estimatedDocumentCount();
                    } catch (Exception ignored) {}
                }
                collections.add(new TableSummary(name, tableType, targetDb, count));
            }
        } catch (Exception e) {
            throw new RuntimeException("Failed to list MongoDB collections: " + e.getMessage(), e);
        }
        return collections;
    }

    @Override
    public TableSchemaDetail describeTable(DataSourceConfig config, String databaseName, String tableName) {
        String targetDb = resolveDbName(config, databaseName);
        try (MongoClient client = createClient(config)) {
            MongoDatabase db = client.getDatabase(targetDb);
            MongoCollection<Document> col = db.getCollection(tableName);

            Map<String, Set<String>> fieldTypes = new LinkedHashMap<>();
            Map<String, Integer> fieldPresence = new LinkedHashMap<>();
            int sampleCount = 0;

            try (MongoCursor<Document> cursor = col.find().limit(50).iterator()) {
                while (cursor.hasNext()) {
                    Document doc = cursor.next();
                    sampleCount++;
                    for (Map.Entry<String, Object> entry : doc.entrySet()) {
                        fieldTypes.computeIfAbsent(entry.getKey(), k -> new LinkedHashSet<>())
                                .add(inferBsonType(entry.getValue()));
                        fieldPresence.merge(entry.getKey(), 1, Integer::sum);
                    }
                }
            }

            List<ColumnSchema> columns = new ArrayList<>();
            for (Map.Entry<String, Set<String>> entry : fieldTypes.entrySet()) {
                String field = entry.getKey();
                String types = String.join(" | ", entry.getValue());
                boolean pk = "_id".equals(field);
                boolean nullable = !pk && fieldPresence.getOrDefault(field, 0) < sampleCount;
                columns.add(new ColumnSchema(field, types, pk, nullable, null, null));
            }

            List<IndexInfo> indexes = new ArrayList<>();
            for (Document idxDoc : col.listIndexes()) {
                String idxName = idxDoc.getString("name");
                boolean unique = Boolean.TRUE.equals(idxDoc.getBoolean("unique"));
                Document keyDoc = idxDoc.get("key", Document.class);
                List<String> cols = keyDoc != null ? new ArrayList<>(keyDoc.keySet()) : List.of();
                indexes.add(new IndexInfo(idxName, unique, cols, "MONGODB_INDEX"));
            }

            Long rowCount = null;
            try {
                rowCount = col.estimatedDocumentCount();
            } catch (Exception ignored) {}

            String sampleQuery = "db." + tableName + ".find({}).limit(50)";
            return new TableSchemaDetail(targetDb, tableName, "COLLECTION", rowCount, columns, indexes, sampleQuery);
        } catch (Exception e) {
            throw new RuntimeException("Failed to inspect MongoDB collection '" + tableName + "': " + e.getMessage(), e);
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
        sqlValidatorService.validateDataHubQuery(queryText, "MONGODB", config.isReadOnly());

        String targetDb = resolveDbName(config, databaseName);
        int safePage = Math.max(0, page);
        int safePageSize = pageSize > 0 ? Math.min(pageSize, 500) : 50;
        String execId = (executionId != null && !executionId.isBlank()) ? executionId : UUID.randomUUID().toString();
        AtomicBoolean cancelled = new AtomicBoolean(false);
        cancelledExecutions.put(execId, cancelled);

        long start = System.currentTimeMillis();
        try (MongoClient client = createClient(config)) {
            MongoDatabase db = client.getDatabase(targetDb);
            String trimmed = queryText.trim();

            Matcher m = MONGO_METHOD_PATTERN.matcher(trimmed);
            if (!m.matches()) {
                throw new IllegalArgumentException(
                        "Expected MongoDB query syntax such as: db.<collection>.find({ ... }) or db.<collection>.aggregate([ ... ])");
            }

            String collectionName = m.group(1);
            String method = m.group(2);
            String argsStr = m.group(3) != null ? m.group(3).trim() : "";
            String chained = m.group(4) != null ? m.group(4).trim() : "";

            MongoCollection<Document> col = db.getCollection(collectionName);
            List<Map<String, Object>> rows = new ArrayList<>();
            Set<String> columnSet = new LinkedHashSet<>();
            boolean hasMore = false;
            long totalRows = 0;

            if ("countDocuments".equals(method) || "count".equals(method)) {
                Document filter = argsStr.isEmpty() ? new Document() : Document.parse(argsStr);
                long cnt = col.countDocuments(filter);
                columnSet.add("count");
                rows.add(Map.of("count", cnt));
                totalRows = 1;
            } else if ("aggregate".equals(method)) {
                BsonArray arr = BsonArray.parse(argsStr.isEmpty() ? "[]" : argsStr);
                List<Document> pipeline = new ArrayList<>();
                for (BsonValue v : arr) {
                    if (v.isDocument()) {
                        pipeline.add(Document.parse(v.asDocument().toJson()));
                    }
                }
                List<Document> pagedPipeline = new ArrayList<>(pipeline);
                if (safePage > 0) {
                    pagedPipeline.add(new Document("$skip", safePage * safePageSize));
                }
                pagedPipeline.add(new Document("$limit", safePageSize + 1));

                try (MongoCursor<Document> cursor = col.aggregate(pagedPipeline).maxTime(30, TimeUnit.SECONDS).iterator()) {
                    while (cursor.hasNext() && !cancelled.get()) {
                        if (rows.size() >= safePageSize) {
                            hasMore = true;
                            break;
                        }
                        Document doc = cursor.next();
                        Map<String, Object> flat = flattenDocument(doc);
                        columnSet.addAll(flat.keySet());
                        rows.add(flat);
                    }
                }
                totalRows = hasMore ? (long) (safePage + 1) * safePageSize + 1 : (long) safePage * safePageSize + rows.size();
            } else {
                // find(filter, projection) + optional .sort({}).skip(n).limit(n)
                List<String> topArgs = splitTopLevelArgs(argsStr);
                Document filter = topArgs.isEmpty() || topArgs.get(0).isBlank() ? new Document() : Document.parse(topArgs.get(0));
                Document projection = topArgs.size() > 1 && !topArgs.get(1).isBlank() ? Document.parse(topArgs.get(1)) : null;

                FindIterable<Document> iterable = col.find(filter).maxTime(30, TimeUnit.SECONDS);
                if (projection != null) {
                    iterable.projection(projection);
                }
                Document sortDoc = extractChainedDoc(chained, "sort");
                if (sortDoc != null) {
                    iterable.sort(sortDoc);
                }
                Integer explicitLimit = extractChainedInt(chained, "limit");
                Integer explicitSkip = extractChainedInt(chained, "skip");

                int skip = (explicitSkip != null ? explicitSkip : 0) + safePage * safePageSize;
                int limit = explicitLimit != null ? Math.min(explicitLimit, safePageSize) : safePageSize;

                iterable.skip(skip).limit(limit + 1);

                try (MongoCursor<Document> cursor = iterable.iterator()) {
                    while (cursor.hasNext() && !cancelled.get()) {
                        if (rows.size() >= limit) {
                            hasMore = true;
                            break;
                        }
                        Document doc = cursor.next();
                        Map<String, Object> flat = flattenDocument(doc);
                        columnSet.addAll(flat.keySet());
                        rows.add(flat);
                    }
                }
                totalRows = col.countDocuments(filter);
            }

            if (cancelled.get()) {
                throw new RuntimeException("Query execution was cancelled by user.");
            }

            long duration = System.currentTimeMillis() - start;
            return new QueryExecutionResult(
                    execId,
                    "MONGODB",
                    "MONGODB",
                    targetDb,
                    new ArrayList<>(columnSet),
                    rows,
                    rows.size(),
                    totalRows,
                    safePage,
                    safePageSize,
                    hasMore,
                    duration
            );
        } catch (Exception e) {
            throw new RuntimeException("MongoDB execution failed: " + e.getMessage(), e);
        } finally {
            cancelledExecutions.remove(execId);
        }
    }

    @Override
    public boolean cancelQuery(String executionId) {
        AtomicBoolean flag = cancelledExecutions.get(executionId);
        if (flag != null) {
            flag.set(true);
            return true;
        }
        return false;
    }

    private MongoClient createClient(DataSourceConfig config) {
        String uri;
        if (config.getJdbcUrl() != null && config.getJdbcUrl().startsWith("mongodb")) {
            uri = config.getJdbcUrl();
        } else {
            int port = config.getPort() > 0 ? config.getPort() : 27017;
            String decryptedPass = encryptionService.decrypt(config.getPassword());
            Map<String, String> extras = parseExtras(config.getExtraParams());
            String authSource = extras.getOrDefault("authSource", "admin");
            StringBuilder sb = new StringBuilder("mongodb://");
            if (config.getUsername() != null && !config.getUsername().isBlank()) {
                sb.append(URLEncoder.encode(config.getUsername(), StandardCharsets.UTF_8));
                if (decryptedPass != null && !decryptedPass.isEmpty()) {
                    sb.append(":").append(URLEncoder.encode(decryptedPass, StandardCharsets.UTF_8));
                }
                sb.append("@");
            }
            sb.append(config.getHost()).append(":").append(port)
                    .append("/").append(resolveDbName(config, null))
                    .append("?authSource=").append(authSource)
                    .append("&connectTimeoutMS=5000&serverSelectionTimeoutMS=5000");
            if (config.isSslEnabled()) {
                sb.append("&tls=true");
            }
            uri = sb.toString();
        }

        MongoClientSettings settings = MongoClientSettings.builder()
                .applyConnectionString(new ConnectionString(uri))
                .applyToSocketSettings(b -> b.connectTimeout(5, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS))
                .applyToClusterSettings(b -> b.serverSelectionTimeout(5, TimeUnit.SECONDS))
                .build();
        return MongoClients.create(settings);
    }

    private String resolveDbName(DataSourceConfig config, String override) {
        if (override != null && !override.isBlank()) return override;
        if (config.getDatabaseName() != null && !config.getDatabaseName().isBlank()) return config.getDatabaseName();
        return "admin";
    }

    private Map<String, Object> flattenDocument(Document doc) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : doc.entrySet()) {
            Object val = entry.getValue();
            if (val instanceof ObjectId oid) {
                map.put(entry.getKey(), oid.toHexString());
            } else if (val instanceof Document sub) {
                map.put(entry.getKey(), sub.toJson());
            } else if (val instanceof List<?> list) {
                try {
                    map.put(entry.getKey(), objectMapper.writeValueAsString(list));
                } catch (Exception e) {
                    map.put(entry.getKey(), String.valueOf(list));
                }
            } else if (val instanceof Date d) {
                map.put(entry.getKey(), d.toInstant().toString());
            } else {
                map.put(entry.getKey(), val);
            }
        }
        return map;
    }

    private String inferBsonType(Object val) {
        if (val == null) return "Null";
        if (val instanceof ObjectId) return "ObjectId";
        if (val instanceof String) return "String";
        if (val instanceof Integer) return "Int32";
        if (val instanceof Long) return "Int64";
        if (val instanceof Double || val instanceof Float) return "Double";
        if (val instanceof Boolean) return "Boolean";
        if (val instanceof Date) return "Date";
        if (val instanceof Document) return "Document";
        if (val instanceof List<?>) return "Array";
        return val.getClass().getSimpleName();
    }

    private List<String> splitTopLevelArgs(String input) {
        if (input == null || input.isBlank()) return List.of();
        List<String> parts = new ArrayList<>();
        int depth = 0;
        boolean inQuotes = false;
        char quoteChar = 0;
        int start = 0;
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (inQuotes) {
                if (c == quoteChar && (i == 0 || input.charAt(i - 1) != '\\')) {
                    inQuotes = false;
                }
            } else {
                if (c == '"' || c == '\'') {
                    inQuotes = true;
                    quoteChar = c;
                } else if (c == '{' || c == '[' || c == '(') {
                    depth++;
                } else if (c == '}' || c == ']' || c == ')') {
                    depth--;
                } else if (c == ',' && depth == 0) {
                    parts.add(input.substring(start, i).trim());
                    start = i + 1;
                }
            }
        }
        parts.add(input.substring(start).trim());
        return parts;
    }

    private Document extractChainedDoc(String chained, String methodName) {
        if (chained == null || chained.isBlank()) return null;
        Pattern p = Pattern.compile("\\." + methodName + "\\s*\\((\\{[\\s\\S]*?\\})\\)");
        Matcher m = p.matcher(chained);
        if (m.find()) {
            return Document.parse(m.group(1));
        }
        return null;
    }

    private Integer extractChainedInt(String chained, String methodName) {
        if (chained == null || chained.isBlank()) return null;
        Pattern p = Pattern.compile("\\." + methodName + "\\s*\\((\\d+)\\)");
        Matcher m = p.matcher(chained);
        if (m.find()) {
            return Integer.parseInt(m.group(1));
        }
        return null;
    }

    private Map<String, String> parseExtras(String extraParams) {
        if (extraParams == null || extraParams.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(extraParams, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }
}

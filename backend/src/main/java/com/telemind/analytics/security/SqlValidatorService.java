package com.telemind.analytics.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import net.sf.jsqlparser.parser.CCJSqlParserUtil;
import net.sf.jsqlparser.statement.Statement;
import net.sf.jsqlparser.statement.select.Select;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

@Service
public class SqlValidatorService {

    private static final Logger log = LoggerFactory.getLogger(SqlValidatorService.class);

    private static final Pattern UNSAFE_KEYWORDS = Pattern.compile(
            "\\b(insert|update|delete|drop|alter|truncate|create|replace|grant|revoke|exec|execute|declare)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern READ_ONLY_SQL_MUTATIONS = Pattern.compile(
            "\\b(insert|update|delete|drop|alter|truncate|create|replace|grant|revoke|exec|execute|declare|merge|call|copy)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern MONGO_WRITE_OPS = Pattern.compile(
            "\\b(insertOne|insertMany|updateOne|updateMany|replaceOne|deleteOne|deleteMany|remove|drop|dropDatabase|dropIndex|createIndex|bulkWrite|findOneAndUpdate|findOneAndDelete|findOneAndReplace|save)\\s*\\(|\\$(out|merge)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final List<String> ALLOWED_READ_ONLY_PREFIXES = List.of(
            "select", "with", "show", "describe", "desc", "explain"
    );

    private final ObjectMapper objectMapper = new ObjectMapper();

    public void validateQuery(String sql) {
        if (sql == null || sql.trim().isEmpty()) {
            throw new IllegalArgumentException("SQL query cannot be empty");
        }

        String trimmedSql = sql.trim();

        // 1. Disallow SQL comments (evasion vectors)
        if (trimmedSql.contains("--") || trimmedSql.contains("/*") || trimmedSql.contains("*/")) {
            throw new SecurityException("Comments are not allowed in SQL queries for security reasons.");
        }

        // 2. Fast check for dangerous mutation keywords
        if (UNSAFE_KEYWORDS.matcher(trimmedSql.toLowerCase()).find()) {
            throw new SecurityException("Unsafe SQL query detected. Only SELECT statements are allowed.");
        }

        // 3. Strict AST Verification via JSqlParser
        try {
            Statement statement = CCJSqlParserUtil.parse(trimmedSql);
            if (!(statement instanceof Select)) {
                throw new SecurityException("Invalid SQL query. Only SELECT queries are supported.");
            }
        } catch (SecurityException se) {
            throw se;
        } catch (Exception e) {
            if (!trimmedSql.toLowerCase().startsWith("select")) {
                throw new SecurityException("Invalid SQL query. Only SELECT queries are supported.");
            }
            log.warn("SQL AST parsing syntax exception: {}", e.getMessage());
            throw new SecurityException("Malformed SQL query: " + e.getMessage());
        }
    }

    /**
     * Multi-engine query validator for DataHub Explorer.
     * Enforces read-only safety when readOnly is true and validates syntax across SQL, MongoDB, and Elasticsearch.
     */
    public void validateDataHubQuery(String query, String dbType, boolean readOnly) {
        if (query == null || query.trim().isEmpty()) {
            throw new IllegalArgumentException("Query cannot be empty.");
        }

        String engine = dbType != null ? dbType.trim().toUpperCase(Locale.ROOT) : "POSTGRESQL";
        String trimmed = query.trim();

        if ("MONGODB".equals(engine)) {
            validateMongoQuery(trimmed, readOnly);
            return;
        }

        if ("ELASTICSEARCH".equals(engine) && (trimmed.startsWith("{") || trimmed.startsWith("["))) {
            try {
                objectMapper.readTree(trimmed);
            } catch (Exception e) {
                throw new IllegalArgumentException("Invalid Elasticsearch JSON DSL: " + e.getMessage());
            }
            return;
        }

        // Strip trailing semicolon and SQL comments for inspection
        String withoutTrailingSemi = trimmed.replaceAll(";+\\s*$", "");
        String stripped = stripCommentsAndLiterals(withoutTrailingSemi);

        if (stripped.contains(";")) {
            throw new SecurityException("Multiple SQL statements in a single execution are not permitted.");
        }

        String normalized = stripped.trim().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty()) {
            throw new IllegalArgumentException("Query contains no executable statement.");
        }

        if (readOnly) {
            boolean allowedPrefix = ALLOWED_READ_ONLY_PREFIXES.stream().anyMatch(
                    p -> normalized.equals(p) || normalized.startsWith(p + " ") || normalized.startsWith(p + "\n") || normalized.startsWith(p + "\t") || normalized.startsWith(p + "(")
            );
            if (!allowedPrefix || READ_ONLY_SQL_MUTATIONS.matcher(normalized).find()) {
                throw new SecurityException("Read-only connection: only SELECT, WITH, SHOW, DESCRIBE, and EXPLAIN queries are allowed.");
            }
        }
    }

    private void validateMongoQuery(String query, boolean readOnly) {
        if (readOnly && MONGO_WRITE_OPS.matcher(query).find()) {
            throw new SecurityException("Read-only MongoDB connection: write, update, delete, and drop operations are blocked.");
        }
        if (query.startsWith("{") || query.startsWith("[")) {
            try {
                objectMapper.readTree(query);
            } catch (Exception e) {
                throw new IllegalArgumentException("Invalid MongoDB JSON filter or pipeline: " + e.getMessage());
            }
        }
    }

    private String stripCommentsAndLiterals(String sql) {
        String noLineComments = sql.replaceAll("--[^\\r\\n]*", " ");
        String noBlockComments = noLineComments.replaceAll("/\\*[\\s\\S]*?\\*/", " ");
        // Replace single-quoted string literals so keywords/semicolons inside strings do not trigger false positives
        return noBlockComments.replaceAll("'([^']|'')*'", "''");
    }
}

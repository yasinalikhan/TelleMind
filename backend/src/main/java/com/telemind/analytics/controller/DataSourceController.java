package com.telemind.analytics.controller;

import com.telemind.analytics.datasource.DataSourceManagerService;
import com.telemind.analytics.datasource.adapter.EngineDescriptor;
import com.telemind.analytics.model.DataSourceConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/datasources")
public class DataSourceController {

    private static final Logger log = LoggerFactory.getLogger(DataSourceController.class);

    private final DataSourceManagerService dataSourceManagerService;

    @Autowired
    public DataSourceController(DataSourceManagerService dataSourceManagerService) {
        this.dataSourceManagerService = dataSourceManagerService;
    }

    @GetMapping("/engines")
    public ResponseEntity<List<Map<String, Object>>> getSupportedEngines() {
        List<Map<String, Object>> engines = EngineDescriptor.SUPPORTED_ENGINES.stream()
                .map(EngineDescriptor::toMap)
                .toList();
        return ResponseEntity.ok(engines);
    }

    @GetMapping
    public ResponseEntity<List<DataSourceConfig>> list() {
        return ResponseEntity.ok(dataSourceManagerService.listForCurrentTenant());
    }

    @PostMapping("/test")
    public ResponseEntity<Map<String, Object>> testConnection(@RequestBody DataSourceConfig config) {
        Map<String, Object> result = dataSourceManagerService.testConnection(config);
        return ResponseEntity.ok(result);
    }

    @PostMapping
    public ResponseEntity<?> save(@RequestBody DataSourceConfig config) {
        if (config.getName() == null || config.getName().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "DataSource name is required"));
        }
        if ((config.getJdbcUrl() == null || config.getJdbcUrl().isBlank())
                && (config.getHost() == null || config.getHost().isBlank())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Host or connection URL is required"));
        }
        if (config.getDatabaseName() == null || config.getDatabaseName().isBlank()) {
            if ("ELASTICSEARCH".equalsIgnoreCase(config.getDbType())) {
                config.setDatabaseName("default");
            } else if (config.getJdbcUrl() == null || config.getJdbcUrl().isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Database name is required"));
            } else {
                config.setDatabaseName("default");
            }
        }
        if (config.getUsername() == null) {
            config.setUsername("");
        }

        DataSourceConfig saved = dataSourceManagerService.save(config);
        return ResponseEntity.ok(saved);
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> update(@PathVariable Long id, @RequestBody DataSourceConfig config) {
        if (config.getName() == null || config.getName().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "DataSource name is required"));
        }
        if ((config.getJdbcUrl() == null || config.getJdbcUrl().isBlank())
                && (config.getHost() == null || config.getHost().isBlank())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Host or connection URL is required"));
        }
        if (config.getDatabaseName() == null || config.getDatabaseName().isBlank()) {
            config.setDatabaseName("default");
        }
        if (config.getUsername() == null) {
            config.setUsername("");
        }

        try {
            DataSourceConfig updated = dataSourceManagerService.update(id, config);
            return ResponseEntity.ok(updated);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable Long id) {
        dataSourceManagerService.delete(id);
        return ResponseEntity.ok(Map.of("success", true, "message", "DataSource removed"));
    }

    @GetMapping("/{id}/tables")
    public ResponseEntity<?> getTables(@PathVariable Long id) {
        try {
            List<Map<String, Object>> tables = dataSourceManagerService.introspectTables(id);
            return ResponseEntity.ok(tables);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/{id}/query")
    public ResponseEntity<?> executeQuery(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        String sql = (String) body.get("sql");
        if (sql == null || sql.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "SQL is required"));
        }
        int maxRows = body.containsKey("maxRows") ? ((Number) body.get("maxRows")).intValue() : 100;

        try {
            Map<String, Object> result = dataSourceManagerService.executeQuery(id, sql, maxRows);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/{id}/sync")
    public ResponseEntity<?> syncTable(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        String tableName = (String) body.get("tableName");
        if (tableName == null || tableName.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "tableName is required"));
        }
        int limit = body.containsKey("limit") ? ((Number) body.get("limit")).intValue() : 5000;

        try {
            Map<String, Object> result = dataSourceManagerService.syncTableToOlap(id, tableName, limit);
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}

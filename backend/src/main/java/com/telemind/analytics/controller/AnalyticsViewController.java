package com.telemind.analytics.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.telemind.analytics.model.AnalyticsView;
import com.telemind.analytics.repository.AnalyticsViewRepository;
import com.telemind.analytics.security.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/views")
public class AnalyticsViewController {

    private static final Logger log = LoggerFactory.getLogger(AnalyticsViewController.class);
    private static final int MAX_NAME_LEN = 150;

    private final AnalyticsViewRepository viewRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public AnalyticsViewController(AnalyticsViewRepository viewRepository) {
        this.viewRepository = viewRepository;
    }

    @GetMapping
    public ResponseEntity<List<AnalyticsView>> listViews(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search) {
        String tenantId = TenantContext.getCurrentTenant();
        String normalizedStatus = normalizeStatusFilter(status);

        List<AnalyticsView> views = normalizedStatus != null
                ? viewRepository.findByTenantIdAndStatusOrderByUpdatedAtDesc(tenantId, normalizedStatus)
                : viewRepository.findByTenantIdOrderByUpdatedAtDesc(tenantId);

        if (search != null && !search.isBlank()) {
            String q = search.trim().toLowerCase(Locale.ROOT);
            views = views.stream()
                    .filter(v -> (v.getName() != null && v.getName().toLowerCase(Locale.ROOT).contains(q))
                            || (v.getQueryText() != null && v.getQueryText().toLowerCase(Locale.ROOT).contains(q))
                            || (v.getDescription() != null && v.getDescription().toLowerCase(Locale.ROOT).contains(q))
                            || (v.getConnectionName() != null && v.getConnectionName().toLowerCase(Locale.ROOT).contains(q)))
                    .toList();
        }
        return ResponseEntity.ok(views);
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getViewById(@PathVariable Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        Optional<AnalyticsView> opt = viewRepository.findByIdAndTenantId(id, tenantId);
        return opt.<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @PostMapping
    public ResponseEntity<?> createView(@RequestBody Map<String, Object> request) {
        String tenantId = TenantContext.getCurrentTenant();
        String name = normalizeBounded(asString(request.get("name")), MAX_NAME_LEN);
        String queryText = asString(request.get("queryText"));

        if (name == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "View name is required"));
        }
        if (queryText == null || queryText.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Query text is required for a view"));
        }

        AnalyticsView view = new AnalyticsView();
        view.setTenantId(tenantId);
        view.setName(name);
        view.setDescription(asString(request.get("description")));
        view.setQueryText(queryText.trim());
        view.setQueryType(normalizeUpperDefault(asString(request.get("queryType")), "SQL", 30));
        view.setSourceType(normalizeUpperDefault(asString(request.get("sourceType")), "AI_COPILOT", 30));
        view.setConnectionId(parseLong(request.get("connectionId")));
        view.setConnectionName(normalizeBounded(asString(request.get("connectionName")), 150));
        view.setDatabaseName(normalizeBounded(asString(request.get("databaseName")), 150));
        view.setEngineType(normalizeBounded(asString(request.get("engineType")), 50));
        view.setChartType(normalizeBounded(asString(request.get("chartType")), 50));
        view.setWidgetConfig(normalizeJsonString(request.get("widgetConfig")));
        view.setStatus(normalizeStatus(asString(request.get("status"))));
        view.setCreatedBy(currentUsername());
        view.setCreatedAt(LocalDateTime.now());
        view.setUpdatedAt(LocalDateTime.now());

        log.info("Creating {} view '{}' for tenant {}", view.getStatus(), view.getName(), tenantId);
        AnalyticsView saved = viewRepository.save(view);
        return ResponseEntity.ok(saved);
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateView(@PathVariable Long id, @RequestBody Map<String, Object> request) {
        String tenantId = TenantContext.getCurrentTenant();
        Optional<AnalyticsView> opt = viewRepository.findByIdAndTenantId(id, tenantId);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        AnalyticsView view = opt.get();
        if (request.containsKey("name")) {
            String name = normalizeBounded(asString(request.get("name")), MAX_NAME_LEN);
            if (name == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "View name cannot be empty"));
            }
            view.setName(name);
        }
        if (request.containsKey("description")) {
            view.setDescription(asString(request.get("description")));
        }
        if (request.containsKey("queryText")) {
            String qt = asString(request.get("queryText"));
            if (qt == null || qt.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Query text cannot be empty"));
            }
            view.setQueryText(qt.trim());
        }
        if (request.containsKey("queryType")) {
            view.setQueryType(normalizeUpperDefault(asString(request.get("queryType")), view.getQueryType(), 30));
        }
        if (request.containsKey("sourceType")) {
            view.setSourceType(normalizeUpperDefault(asString(request.get("sourceType")), view.getSourceType(), 30));
        }
        if (request.containsKey("connectionId")) {
            view.setConnectionId(parseLong(request.get("connectionId")));
        }
        if (request.containsKey("connectionName")) {
            view.setConnectionName(normalizeBounded(asString(request.get("connectionName")), 150));
        }
        if (request.containsKey("databaseName")) {
            view.setDatabaseName(normalizeBounded(asString(request.get("databaseName")), 150));
        }
        if (request.containsKey("engineType")) {
            view.setEngineType(normalizeBounded(asString(request.get("engineType")), 50));
        }
        if (request.containsKey("chartType")) {
            view.setChartType(normalizeBounded(asString(request.get("chartType")), 50));
        }
        if (request.containsKey("widgetConfig")) {
            view.setWidgetConfig(normalizeJsonString(request.get("widgetConfig")));
        }
        if (request.containsKey("status")) {
            view.setStatus(normalizeStatus(asString(request.get("status"))));
        }
        view.setUpdatedAt(LocalDateTime.now());

        log.info("Updating view {} ('{}', status={}) for tenant {}", id, view.getName(), view.getStatus(), tenantId);
        return ResponseEntity.ok(viewRepository.save(view));
    }

    @PatchMapping("/{id}/publish")
    public ResponseEntity<?> publishView(@PathVariable Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        Optional<AnalyticsView> opt = viewRepository.findByIdAndTenantId(id, tenantId);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        AnalyticsView view = opt.get();
        view.setStatus("SAVED");
        view.setUpdatedAt(LocalDateTime.now());
        log.info("Published draft view {} ('{}') for tenant {}", id, view.getName(), tenantId);
        return ResponseEntity.ok(viewRepository.save(view));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteView(@PathVariable Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        Optional<AnalyticsView> opt = viewRepository.findByIdAndTenantId(id, tenantId);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        viewRepository.delete(opt.get());
        log.info("Deleted view {} for tenant {}", id, tenantId);
        return ResponseEntity.ok(Map.of("message", "View deleted successfully"));
    }

    private String normalizeStatus(String raw) {
        if (raw == null || raw.isBlank()) return "DRAFT";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        return "SAVED".equals(upper) || "PUBLISHED".equals(upper) ? "SAVED" : "DRAFT";
    }

    private String normalizeStatusFilter(String raw) {
        if (raw == null || raw.isBlank() || "ALL".equalsIgnoreCase(raw.trim())) return null;
        return normalizeStatus(raw);
    }

    private String normalizeUpperDefault(String raw, String fallback, int maxLen) {
        String val = (raw != null && !raw.isBlank()) ? raw.trim().toUpperCase(Locale.ROOT) : fallback;
        return normalizeBounded(val, maxLen);
    }

    private String normalizeBounded(String raw, int maxLen) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }

    private String normalizeJsonString(Object raw) {
        if (raw == null) return null;
        if (raw instanceof String s) {
            return s.isBlank() ? null : s;
        }
        try {
            return objectMapper.writeValueAsString(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private Long parseLong(Object raw) {
        if (raw == null) return null;
        if (raw instanceof Number n) return n.longValue();
        try {
            String s = raw.toString().trim();
            return s.isEmpty() ? null : Long.valueOf(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String asString(Object o) {
        return o != null ? String.valueOf(o) : null;
    }

    private String currentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return (auth != null && auth.getName() != null && !auth.getName().isBlank()) ? auth.getName() : "anonymous";
    }
}

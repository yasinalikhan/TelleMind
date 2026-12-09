package com.telemind.analytics.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.telemind.analytics.model.DashboardConfig;
import com.telemind.analytics.repository.DashboardRepository;
import com.telemind.analytics.security.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping({"/api/dashboards", "/api/workspaces"})
public class DashboardController {

    private static final Logger log = LoggerFactory.getLogger(DashboardController.class);
    private static final int MAX_NAME_LENGTH = 150;

    private final DashboardRepository dashboardRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public DashboardController(DashboardRepository dashboardRepository) {
        this.dashboardRepository = dashboardRepository;
    }

    @GetMapping
    public ResponseEntity<List<DashboardConfig>> getAllDashboards() {
        String tenantId = TenantContext.getCurrentTenant();
        log.info("Fetching dashboards/workspaces for tenant: {}", tenantId);
        List<DashboardConfig> dashboards = dashboardRepository.findByTenantId(tenantId);
        return ResponseEntity.ok(dashboards);
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getDashboardById(@PathVariable Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        log.info("Fetching dashboard/workspace {} for tenant: {}", id, tenantId);
        Optional<DashboardConfig> configOpt = dashboardRepository.findByIdAndTenantId(id, tenantId);
        if (configOpt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(configOpt.get());
    }

    @PostMapping
    public ResponseEntity<?> createDashboard(@RequestBody Map<String, String> request) {
        String tenantId = TenantContext.getCurrentTenant();
        String name = normalizeName(request.get("name"));
        String layoutConfig = normalizeLayoutConfig(request.get("layoutConfig"));

        if (name == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Workspace name is required"));
        }

        log.info("Creating dashboard/workspace '{}' for tenant: {}", name, tenantId);
        DashboardConfig config = new DashboardConfig();
        config.setName(name);
        config.setTenantId(tenantId);
        config.setLayoutConfig(layoutConfig);

        DashboardConfig saved = dashboardRepository.save(config);
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/save")
    public ResponseEntity<?> saveWorkspace(@RequestBody Map<String, Object> request) {
        String tenantId = TenantContext.getCurrentTenant();
        String name = normalizeName(request.get("name") != null ? String.valueOf(request.get("name")) : null);
        String layoutConfig = normalizeLayoutConfig(request.get("layoutConfig"));
        Object idObj = request.get("id");

        if (name == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Workspace name is required"));
        }

        DashboardConfig config = null;
        Long parsedId = parseId(idObj);
        if (parsedId != null) {
            Optional<DashboardConfig> existingOpt = dashboardRepository.findByIdAndTenantId(parsedId, tenantId);
            if (existingOpt.isPresent()) {
                config = existingOpt.get();
                config.setName(name);
                config.setLayoutConfig(layoutConfig);
                log.info("Updating existing workspace {} ('{}') in database for tenant: {}", parsedId, name, tenantId);
            } else {
                log.info("Workspace ID {} not found for tenant {}, creating new workspace '{}'", parsedId, tenantId, name);
            }
        }

        if (config == null) {
            config = new DashboardConfig();
            config.setName(name);
            config.setTenantId(tenantId);
            config.setLayoutConfig(layoutConfig);
            log.info("Saving new workspace '{}' to database for tenant: {}", name, tenantId);
        }

        DashboardConfig saved = dashboardRepository.save(config);
        return ResponseEntity.ok(saved);
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateDashboard(@PathVariable Long id, @RequestBody Map<String, String> request) {
        String tenantId = TenantContext.getCurrentTenant();
        Optional<DashboardConfig> configOpt = dashboardRepository.findByIdAndTenantId(id, tenantId);
        if (configOpt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        String name = normalizeName(request.get("name"));
        String layoutConfig = request.containsKey("layoutConfig")
                ? normalizeLayoutConfig(request.get("layoutConfig"))
                : null;

        DashboardConfig config = configOpt.get();
        if (name != null) {
            config.setName(name);
        }
        if (layoutConfig != null) {
            config.setLayoutConfig(layoutConfig);
        }

        log.info("Updating dashboard/workspace {} ('{}') in database for tenant: {}", id, config.getName(), tenantId);
        DashboardConfig saved = dashboardRepository.save(config);
        return ResponseEntity.ok(saved);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteDashboard(@PathVariable Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        Optional<DashboardConfig> configOpt = dashboardRepository.findByIdAndTenantId(id, tenantId);
        if (configOpt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        log.info("Deleting dashboard/workspace {} for tenant: {}", id, tenantId);
        dashboardRepository.delete(configOpt.get());
        return ResponseEntity.ok(Map.of("message", "Workspace deleted successfully"));
    }

    private String normalizeName(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        return trimmed.length() > MAX_NAME_LENGTH ? trimmed.substring(0, MAX_NAME_LENGTH) : trimmed;
    }

    private String normalizeLayoutConfig(Object raw) {
        if (raw == null) return "[]";
        if (raw instanceof String s) {
            return s.isBlank() ? "[]" : s;
        }
        try {
            return objectMapper.writeValueAsString(raw);
        } catch (Exception e) {
            return "[]";
        }
    }

    private Long parseId(Object idObj) {
        if (idObj == null) return null;
        if (idObj instanceof Number n) return n.longValue();
        String s = idObj.toString().trim();
        if (s.isEmpty()) return null;
        try {
            return Long.valueOf(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}

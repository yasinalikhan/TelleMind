package com.telemind.analytics.controller;

import com.telemind.analytics.model.SavedQuery;
import com.telemind.analytics.repository.SavedQueryRepository;
import com.telemind.analytics.security.TenantContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/queries")
public class SavedQueryController {

    private static final Logger log = LoggerFactory.getLogger(SavedQueryController.class);

    private final SavedQueryRepository savedQueryRepository;

    public SavedQueryController(SavedQueryRepository savedQueryRepository) {
        this.savedQueryRepository = savedQueryRepository;
    }

    @GetMapping
    public ResponseEntity<List<SavedQuery>> getSavedQueries(@RequestParam(required = false) String folder) {
        String tenantId = TenantContext.getCurrentTenant();
        String username = currentUsername();
        log.info("Fetching saved queries for tenant: {} (user: {})", tenantId, username);

        List<SavedQuery> all = savedQueryRepository.findAccessibleForUser(tenantId, username);
        List<SavedQuery> filtered = all.stream()
                .filter(q -> isUserAuthorizedToView(q, username))
                .filter(q -> folder == null || folder.isBlank() || "ALL".equalsIgnoreCase(folder)
                        || folder.equalsIgnoreCase(q.getFolder() != null ? q.getFolder() : "Default"))
                .toList();
        return ResponseEntity.ok(filtered);
    }

    @PostMapping
    public ResponseEntity<?> saveQuery(@RequestBody Map<String, Object> request) {
        String tenantId = TenantContext.getCurrentTenant();
        String username = currentUsername();
        String title = asString(request.get("title"));
        String queryText = asString(request.get("queryText"));
        String queryType = asString(request.get("queryType"));
        if (queryType == null || queryType.isBlank()) queryType = "SQL";
        String description = asString(request.get("description"));
        String category = asString(request.get("category"));
        if (category == null || category.isBlank()) category = "General";
        String chartType = asString(request.get("chartType"));
        String folder = asString(request.get("folder"));
        String databaseName = asString(request.get("databaseName"));
        String engineType = asString(request.get("engineType"));
        String sharedWith = asString(request.get("sharedWith"));
        boolean shared = Boolean.TRUE.equals(request.get("shared")) || "true".equalsIgnoreCase(asString(request.get("shared")));
        Long connectionId = request.get("connectionId") instanceof Number n ? n.longValue() : null;

        if (title == null || title.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Query title is required"));
        }
        if (queryText == null || queryText.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Query text cannot be empty"));
        }

        log.info("Saving query '{}' for tenant: {} (folder: {})", title, tenantId, folder);
        SavedQuery query = new SavedQuery(
                title.trim(),
                queryText.trim(),
                queryType,
                description,
                category,
                chartType,
                tenantId
        );
        query.setFolder(folder != null && !folder.isBlank() ? folder.trim() : "Default");
        query.setConnectionId(connectionId);
        query.setDatabaseName(databaseName);
        query.setEngineType(engineType);
        query.setCreatedBy(username);
        if (canShareQueries()) {
            query.setShared(shared);
            query.setSharedWith(sharedWith);
        }

        SavedQuery saved = savedQueryRepository.save(query);
        return ResponseEntity.ok(saved);
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateQuery(@PathVariable Long id, @RequestBody Map<String, Object> request) {
        String tenantId = TenantContext.getCurrentTenant();
        String username = currentUsername();
        Optional<SavedQuery> opt = savedQueryRepository.findByIdAndTenantId(id, tenantId);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        SavedQuery q = opt.get();
        if (!canModify(q, username)) {
            return ResponseEntity.status(403).body(Map.of("error", "You do not have permission to edit this saved query."));
        }

        if (request.containsKey("title") && request.get("title") != null) q.setTitle(asString(request.get("title")).trim());
        if (request.containsKey("queryText") && request.get("queryText") != null) q.setQueryText(asString(request.get("queryText")).trim());
        if (request.containsKey("queryType")) q.setQueryType(asString(request.get("queryType")));
        if (request.containsKey("description")) q.setDescription(asString(request.get("description")));
        if (request.containsKey("category")) q.setCategory(asString(request.get("category")));
        if (request.containsKey("chartType")) q.setChartType(asString(request.get("chartType")));
        if (request.containsKey("folder")) q.setFolder(asString(request.get("folder")));
        if (request.containsKey("databaseName")) q.setDatabaseName(asString(request.get("databaseName")));
        if (request.containsKey("engineType")) q.setEngineType(asString(request.get("engineType")));
        if (request.containsKey("connectionId")) {
            q.setConnectionId(request.get("connectionId") instanceof Number n ? n.longValue() : null);
        }
        if (request.containsKey("shared") && canShareQueries()) {
            q.setShared(Boolean.TRUE.equals(request.get("shared")) || "true".equalsIgnoreCase(asString(request.get("shared"))));
        }
        if (request.containsKey("sharedWith") && canShareQueries()) {
            q.setSharedWith(asString(request.get("sharedWith")));
        }
        q.setUpdatedAt(LocalDateTime.now());

        SavedQuery updated = savedQueryRepository.save(q);
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteQuery(@PathVariable Long id) {
        String tenantId = TenantContext.getCurrentTenant();
        String username = currentUsername();
        Optional<SavedQuery> opt = savedQueryRepository.findByIdAndTenantId(id, tenantId);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        SavedQuery q = opt.get();
        if (!canModify(q, username)) {
            return ResponseEntity.status(403).body(Map.of("error", "You do not have permission to delete this saved query."));
        }

        log.info("Deleting saved query {} for tenant: {}", id, tenantId);
        savedQueryRepository.delete(q);
        return ResponseEntity.ok(Map.of("message", "Query deleted successfully"));
    }

    private boolean isUserAuthorizedToView(SavedQuery q, String username) {
        if (q.getCreatedBy() == null || q.getCreatedBy().equalsIgnoreCase(username) || isAdmin()) {
            return true;
        }
        if (!q.isShared()) return false;
        String sw = q.getSharedWith();
        if (sw == null || sw.isBlank() || "*".equals(sw.trim())) return true;
        return Arrays.stream(sw.split(","))
                .map(String::trim)
                .anyMatch(u -> u.equalsIgnoreCase(username));
    }

    private boolean canModify(SavedQuery q, String username) {
        return q.getCreatedBy() == null || q.getCreatedBy().equalsIgnoreCase(username) || isAdmin();
    }

    private boolean canShareQueries() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getAuthorities() == null) return true;
        for (GrantedAuthority ga : auth.getAuthorities()) {
            if ("ROLE_VIEWER".equalsIgnoreCase(ga.getAuthority()) || "VIEWER".equalsIgnoreCase(ga.getAuthority())) {
                return false;
            }
        }
        return true;
    }

    private boolean isAdmin() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getAuthorities() == null) return false;
        return auth.getAuthorities().stream()
                .anyMatch(a -> "ADMIN".equalsIgnoreCase(a.getAuthority()) || "ROLE_ADMIN".equalsIgnoreCase(a.getAuthority()));
    }

    private String currentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return (auth != null && auth.getName() != null && !auth.getName().isBlank()) ? auth.getName() : "anonymous";
    }

    private String asString(Object o) {
        return o != null ? String.valueOf(o) : null;
    }
}

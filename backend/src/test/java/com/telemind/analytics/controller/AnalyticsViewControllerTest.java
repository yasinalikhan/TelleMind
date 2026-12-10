package com.telemind.analytics.controller;

import com.telemind.analytics.model.AnalyticsView;
import com.telemind.analytics.repository.AnalyticsViewRepository;
import com.telemind.analytics.security.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AnalyticsViewControllerTest {

    @Mock
    private AnalyticsViewRepository viewRepository;

    @InjectMocks
    private AnalyticsViewController viewController;

    @BeforeEach
    void setUp() {
        TenantContext.setCurrentTenant("tenant_1");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void testCreateDraftAndSavedViews_IncludesQueryMetadata() {
        when(viewRepository.save(any(AnalyticsView.class))).thenAnswer(inv -> {
            AnalyticsView v = inv.getArgument(0);
            v.setId(101L);
            return v;
        });

        Map<String, Object> req = new HashMap<>();
        req.put("name", "Regional Revenue Draft");
        req.put("description", "Draft view for Q3 revenue review");
        req.put("queryText", "SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region");
        req.put("queryType", "SQL");
        req.put("sourceType", "DATAHUB");
        req.put("connectionId", 5L);
        req.put("connectionName", "Prod Postgres");
        req.put("databaseName", "telemind");
        req.put("engineType", "POSTGRESQL");
        req.put("chartType", "bar");
        req.put("status", "DRAFT");

        ResponseEntity<?> res = viewController.createView(req);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        AnalyticsView saved = (AnalyticsView) res.getBody();
        assertNotNull(saved);
        assertEquals(101L, saved.getId());
        assertEquals("DRAFT", saved.getStatus());
        assertEquals("SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region", saved.getQueryText());
        assertEquals("Prod Postgres", saved.getConnectionName());
        assertEquals("POSTGRESQL", saved.getEngineType());
    }

    @Test
    void testListViews_FiltersByStatusAndSearch() {
        AnalyticsView draft = new AnalyticsView();
        draft.setId(1L);
        draft.setName("Draft Churn View");
        draft.setQueryText("SELECT plan, COUNT(*) FROM subscriber GROUP BY plan");
        draft.setStatus("DRAFT");
        draft.setTenantId("tenant_1");

        when(viewRepository.findByTenantIdAndStatusOrderByUpdatedAtDesc("tenant_1", "DRAFT"))
                .thenReturn(List.of(draft));

        ResponseEntity<List<AnalyticsView>> res = viewController.listViews("DRAFT", "subscriber");
        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertNotNull(res.getBody());
        assertEquals(1, res.getBody().size());
        assertEquals("Draft Churn View", res.getBody().get(0).getName());
    }

    @Test
    void testPublishDraftView_PromotesStatusToSaved() {
        AnalyticsView draft = new AnalyticsView();
        draft.setId(7L);
        draft.setName("WIP Network View");
        draft.setQueryText("SELECT tower, data_mb FROM usage");
        draft.setStatus("DRAFT");
        draft.setTenantId("tenant_1");

        when(viewRepository.findByIdAndTenantId(7L, "tenant_1")).thenReturn(Optional.of(draft));
        when(viewRepository.save(any(AnalyticsView.class))).thenAnswer(inv -> inv.getArgument(0));

        ResponseEntity<?> res = viewController.publishView(7L);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        AnalyticsView published = (AnalyticsView) res.getBody();
        assertNotNull(published);
        assertEquals("SAVED", published.getStatus());
    }
}

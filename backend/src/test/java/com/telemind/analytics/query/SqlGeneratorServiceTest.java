package com.telemind.analytics.query;

import com.telemind.analytics.model.CustomDataset;
import com.telemind.analytics.repository.CustomDatasetRepository;
import com.telemind.analytics.security.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Proxy;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

public class SqlGeneratorServiceTest {

    @AfterEach
    void cleanup() {
        TenantContext.clear();
    }

    private SqlGeneratorService createService(List<CustomDataset> datasets) {
        CustomDatasetRepository repo = (CustomDatasetRepository) Proxy.newProxyInstance(
                CustomDatasetRepository.class.getClassLoader(),
                new Class<?>[]{CustomDatasetRepository.class},
                (proxy, method, args) -> {
                    if ("findByTenantId".equals(method.getName())) {
                        return datasets;
                    }
                    return null;
                }
        );
        SqlGeneratorService service = new SqlGeneratorService(repo, null);
        // Force heuristics path by clearing apiUrl / apiKey
        ReflectionTestUtils.setField(service, "apiUrl", "");
        ReflectionTestUtils.setField(service, "apiKey", "");
        return service;
    }

    @Test
    public void testDirectSqlWithUnderscoreColumnsAndTelecomKpisAllowed() {
        TenantContext.setCurrentTenant("tenant_1");
        SqlGeneratorService service = createService(List.of());

        String sql1 = "SELECT msisdn, recharge_amount FROM subscriber ORDER BY recharge_amount DESC";
        assertEquals(sql1, service.generateSql(sql1));

        String sql2 = "SELECT kpi_name, metric_value, target_value FROM telecom_kpis ORDER BY kpi_name";
        assertEquals(sql2, service.generateSql(sql2));
    }

    @Test
    public void testCustomDatasetAliasResolvedInDirectSql() {
        TenantContext.setCurrentTenant("tenant_1");
        CustomDataset ds = new CustomDataset();
        ds.setTableName("test_sales");
        ds.setSchemaJson("{\"region\":\"VARCHAR(255)\",\"amount\":\"NUMERIC\"}");

        SqlGeneratorService service = createService(List.of(ds));
        String resolved = service.generateSql("SELECT region, SUM(amount) FROM test_sales GROUP BY region;");
        assertEquals("SELECT region, SUM(amount) FROM ds_tenant_1_test_sales GROUP BY region", resolved);
    }

    @Test
    public void testMissingTableThrowsIllegalArgumentException() {
        TenantContext.setCurrentTenant("tenant_1");
        SqlGeneratorService service = createService(List.of());

        assertThrows(IllegalArgumentException.class,
                () -> service.generateSql("SELECT * FROM missing_table"));
    }

    @Test
    public void testNaturalLanguageChartQueriesGenerateValidSql() {
        TenantContext.setCurrentTenant("tenant_1");
        SqlGeneratorService service = createService(List.of());

        String barSql = service.generateSql("Show revenue by region as bar chart");
        assertTrue(barSql.toLowerCase().contains("from revenue"));
        assertTrue(barSql.toLowerCase().contains("group by region"));

        String catSql = service.generateSql("Show revenue by category in a pie chart");
        assertTrue(catSql.toLowerCase().contains("from revenue"));
        assertTrue(catSql.toLowerCase().contains("group by category"));

        String tblSql = service.generateSql("Show all revenue records in a table");
        assertTrue(tblSql.toLowerCase().contains("from revenue"));
    }
}

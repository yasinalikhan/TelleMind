package com.telemind.analytics.datasource;

import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.repository.CustomDatasetRepository;
import com.telemind.analytics.repository.DataSourceConfigRepository;
import com.telemind.analytics.security.SqlValidatorService;
import com.telemind.analytics.semantic.InMemoryOlapEngine;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DataSourceManagerServiceTest {

    private DataSourceConfigRepository repository;
    private SqlValidatorService sqlValidatorService;
    private InMemoryOlapEngine inMemoryOlapEngine;
    private CustomDatasetRepository customDatasetRepository;
    private DataSourceManagerService managerService;

    @BeforeEach
    void setUp() {
        repository = mock(DataSourceConfigRepository.class);
        sqlValidatorService = new SqlValidatorService();
        inMemoryOlapEngine = new InMemoryOlapEngine();
        customDatasetRepository = mock(CustomDatasetRepository.class);

        managerService = new DataSourceManagerService(
                repository,
                sqlValidatorService,
                inMemoryOlapEngine,
                customDatasetRepository
        );
    }

    @Test
    void testResolveJdbcUrl_PostgreSql() {
        DataSourceConfig config = new DataSourceConfig("Primary PG", "POSTGRESQL", "db.example.com", 5432, "my_db", "user", "pass", "tenant_1");
        String url = managerService.resolveJdbcUrl(config);
        assertEquals("jdbc:postgresql://db.example.com:5432/my_db?loginTimeout=5&connectTimeout=5", url);
    }

    @Test
    void testResolveJdbcUrl_MySql() {
        DataSourceConfig config = new DataSourceConfig("Primary MySQL", "MYSQL", "10.0.0.5", 3306, "billing", "root", "pass", "tenant_1");
        String url = managerService.resolveJdbcUrl(config);
        assertEquals("jdbc:mysql://10.0.0.5:3306/billing?connectTimeout=5000&socketTimeout=5000", url);
    }

    @Test
    void testResolveJdbcUrl_CustomUrlOverrides() {
        DataSourceConfig config = new DataSourceConfig("Custom", "GENERIC_JDBC", "host", 1521, "db", "u", "p", "tenant_1");
        config.setJdbcUrl("jdbc:oracle:thin:@host:1521:db");
        String url = managerService.resolveJdbcUrl(config);
        assertEquals("jdbc:oracle:thin:@host:1521:db", url);
    }

    @Test
    void testTestConnection_HandlesUnreachableHostGracefully() {
        DataSourceConfig unreachable = new DataSourceConfig("Bad Host", "POSTGRESQL", "192.0.2.1", 5432, "test", "u", "p", "tenant_1");
        Map<String, Object> result = managerService.testConnection(unreachable);
        assertNotNull(result);
        assertEquals(false, result.get("success"));
        assertTrue(String.valueOf(result.get("message")).contains("Connection failed"));
    }
}

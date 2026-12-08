package com.telemind.analytics.datasource;

import com.telemind.analytics.datasource.adapter.EngineDescriptor;
import com.telemind.analytics.datasource.adapter.JdbcQueryEngineAdapter;
import com.telemind.analytics.datasource.adapter.QueryEngineAdapter;
import com.telemind.analytics.model.DataSourceConfig;
import com.telemind.analytics.model.QueryHistory;
import com.telemind.analytics.repository.CustomDatasetRepository;
import com.telemind.analytics.repository.DataSourceConfigRepository;
import com.telemind.analytics.repository.QueryHistoryRepository;
import com.telemind.analytics.security.CredentialEncryptionService;
import com.telemind.analytics.security.SqlValidatorService;
import com.telemind.analytics.security.TenantContext;
import com.telemind.analytics.semantic.InMemoryOlapEngine;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DataHubBackendTest {

    private CredentialEncryptionService encryptionService;
    private SqlValidatorService sqlValidatorService;
    private JdbcQueryEngineAdapter jdbcAdapter;
    private ResultExportService exportService;
    private DataSourceConfigRepository dsRepo;
    private DataSourceManagerService dataSourceManagerService;
    private QueryHistoryRepository historyRepository;
    private DataHubService dataHubService;

    private DataSourceConfig h2Config;

    @BeforeEach
    void setUp() throws Exception {
        TenantContext.setCurrentTenant("tenant_test");
        encryptionService = new CredentialEncryptionService("unit-test-secret-key-32-chars!!");
        sqlValidatorService = new SqlValidatorService();
        jdbcAdapter = new JdbcQueryEngineAdapter(encryptionService, sqlValidatorService);
        exportService = new ResultExportService();
        dsRepo = mock(DataSourceConfigRepository.class);
        historyRepository = mock(QueryHistoryRepository.class);
        dataSourceManagerService = new DataSourceManagerService(
                dsRepo,
                sqlValidatorService,
                new InMemoryOlapEngine(),
                mock(CustomDatasetRepository.class),
                encryptionService,
                List.of(jdbcAdapter),
                jdbcAdapter
        );
        dataHubService = new DataHubService(dataSourceManagerService, historyRepository, sqlValidatorService, exportService);

        String h2Url = "jdbc:h2:mem:datahub_test_db;DB_CLOSE_DELAY=-1";
        try (Connection conn = DriverManager.getConnection(h2Url, "sa", "");
             Statement st = conn.createStatement()) {
            st.execute("DROP TABLE IF EXISTS EMPLOYEES");
            st.execute("CREATE TABLE EMPLOYEES (ID INT PRIMARY KEY, FULL_NAME VARCHAR(100) NOT NULL, DEPT VARCHAR(50) DEFAULT 'Engineering', SALARY DECIMAL(10,2))");
            st.execute("CREATE INDEX IDX_EMP_DEPT ON EMPLOYEES(DEPT)");
            st.execute("INSERT INTO EMPLOYEES (ID, FULL_NAME, DEPT, SALARY) VALUES (1, 'Alice Khan', 'Network', 95000.00), (2, 'Bilal Noor', 'Core BI', 105000.00), (3, 'Sara Aziz', 'Network', 88000.00)");
        }

        h2Config = new DataSourceConfig("H2 Explorer", "GENERIC_JDBC", "localhost", 5432, "datahub_test_db", "sa", encryptionService.encrypt(""), "tenant_test");
        h2Config.setId(42L);
        h2Config.setJdbcUrl(h2Url);
        h2Config.setReadOnly(true);

        when(dsRepo.findByIdAndTenantId(42L, "tenant_test")).thenReturn(Optional.of(h2Config));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void testCredentialEncryptionRoundTripAndJsonPasswordHidden() {
        String encrypted = encryptionService.encrypt("super-secret-db-pass");
        assertTrue(encrypted.startsWith("ENC:v1:"));
        assertNotEquals("super-secret-db-pass", encrypted);
        assertEquals("super-secret-db-pass", encryptionService.decrypt(encrypted));

        DataSourceConfig cfg = new DataSourceConfig("PG", "POSTGRESQL", "localhost", 5432, "db", "user", "secret", "tenant_1");
        assertFalse(cfg.toString().contains("secret"));
    }

    @Test
    void testAllTenRequiredEnginesCatalogPresent() {
        List<String> ids = EngineDescriptor.SUPPORTED_ENGINES.stream().map(EngineDescriptor::id).toList();
        assertTrue(ids.containsAll(List.of(
                "POSTGRESQL", "MYSQL", "MSSQL", "MONGODB",
                "HIVE", "TRINO", "IMPALA", "SPARK_SQL",
                "CLICKHOUSE", "ELASTICSEARCH"
        )));
    }

    @Test
    void testJdbcIntrospectionAndStructureAndQueryPagination() {
        Map<String, Object> ping = jdbcAdapter.testConnection(h2Config);
        assertEquals(true, ping.get("success"));

        List<QueryEngineAdapter.DatabaseInfo> dbs = dataHubService.listDatabases(42L);
        assertFalse(dbs.isEmpty());

        List<QueryEngineAdapter.TableSummary> tables = dataHubService.listTables(42L, "DATAHUB_TEST_DB");
        assertTrue(tables.stream().anyMatch(t -> "EMPLOYEES".equalsIgnoreCase(t.tableName())));

        QueryEngineAdapter.TableSchemaDetail detail = dataHubService.describeTable(42L, "DATAHUB_TEST_DB", "EMPLOYEES");
        assertEquals(3L, detail.rowCount());
        assertTrue(detail.columns().stream().anyMatch(c -> "ID".equalsIgnoreCase(c.name()) && c.primaryKey()));
        assertTrue(detail.columns().stream().anyMatch(c -> "FULL_NAME".equalsIgnoreCase(c.name()) && !c.nullable()));
        assertTrue(detail.indexes().stream().anyMatch(i -> i.columns().stream().anyMatch("DEPT"::equalsIgnoreCase)));
        assertTrue(detail.sampleQuery().toUpperCase().contains("SELECT * FROM"));

        QueryEngineAdapter.QueryExecutionResult page0 = dataHubService.executeQuery(
                42L, "DATAHUB_TEST_DB", "SELECT ID, FULL_NAME, DEPT FROM EMPLOYEES ORDER BY ID", 0, 2, "exec-1");
        assertEquals(2, page0.rowCount());
        assertTrue(page0.hasMore());
        assertEquals(List.of("ID", "FULL_NAME", "DEPT"), page0.columns());

        QueryEngineAdapter.QueryExecutionResult page1 = dataHubService.executeQuery(
                42L, "DATAHUB_TEST_DB", "SELECT ID, FULL_NAME, DEPT FROM EMPLOYEES ORDER BY ID", 1, 2, "exec-2");
        assertEquals(1, page1.rowCount());
        assertFalse(page1.hasMore());

        verify(historyRepository, times(2)).save(any(QueryHistory.class));
    }

    @Test
    void testReadOnlyValidationAcrossDialects() {
        // Read-only SQL blocks mutations
        assertThrows(SecurityException.class,
                () -> sqlValidatorService.validateDataHubQuery("DELETE FROM employees WHERE id = 1", "POSTGRESQL", true));
        assertThrows(SecurityException.class,
                () -> sqlValidatorService.validateDataHubQuery("SELECT 1; DROP TABLE employees", "MYSQL", true));
        assertDoesNotThrow(
                () -> sqlValidatorService.validateDataHubQuery("SELECT * FROM employees LIMIT 10;", "POSTGRESQL", true));

        // Read-only MongoDB blocks writes/$out
        assertThrows(SecurityException.class,
                () -> sqlValidatorService.validateDataHubQuery("db.users.deleteMany({})", "MONGODB", true));
        assertThrows(SecurityException.class,
                () -> sqlValidatorService.validateDataHubQuery("db.users.aggregate([{\"$out\": \"evil\"}])", "MONGODB", true));
        assertDoesNotThrow(
                () -> sqlValidatorService.validateDataHubQuery("db.users.find({\"active\": true}).limit(20)", "MONGODB", true));
    }

    @Test
    void testResultExportFormatsCsvXlsxJsonPdf() throws Exception {
        List<String> cols = List.of("id", "name", "dept");
        List<Map<String, Object>> rows = List.of(
                Map.of("id", 1, "name", "Alice, Khan", "dept", "Network"),
                Map.of("id", 2, "name", "Bilal", "dept", "Core BI")
        );

        byte[] csv = exportService.export("CSV", "Employees", cols, rows);
        String csvStr = new String(csv);
        assertTrue(csvStr.contains("\"Alice, Khan\""));

        byte[] json = exportService.export("JSON", "Employees", cols, rows);
        assertTrue(new String(json).contains("Bilal"));

        byte[] xlsx = exportService.export("XLSX", "Employees", cols, rows);
        try (var wb = WorkbookFactory.create(new ByteArrayInputStream(xlsx))) {
            assertEquals("id", wb.getSheetAt(0).getRow(0).getCell(0).getStringCellValue());
            assertEquals(1.0, wb.getSheetAt(0).getRow(1).getCell(0).getNumericCellValue());
        }

        byte[] pdf = exportService.export("PDF", "Employees", cols, rows);
        assertTrue(pdf.length > 100);
        assertEquals("%PDF", new String(pdf, 0, 4));
    }
}

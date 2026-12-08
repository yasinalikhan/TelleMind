import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { DataHubExplorerComponent } from './datahub-explorer.component';

describe('DataHubExplorerComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DataHubExplorerComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function flushInitialRequests() {
    for (let pass = 0; pass < 4; pass++) {
      const pending = httpMock.match(() => true);
      if (pending.length === 0) break;
      pending.forEach(req => {
        if (req.request.url.endsWith('/engines')) {
          req.flush([]);
        } else if (req.request.url.endsWith('/datasources')) {
          req.flush([
            {
              id: 1,
              name: 'Prod Postgres',
              dbType: 'POSTGRESQL',
              host: 'localhost',
              port: 5432,
              databaseName: 'telecom',
              username: 'postgres',
              readOnly: true,
              status: 'CONNECTED'
            }
          ]);
        } else if (req.request.url.includes('/databases')) {
          req.flush([{ name: 'telecom', engine: 'POSTGRESQL', active: true }]);
        } else if (req.request.url.includes('/tables')) {
          req.flush([
            { tableName: 'employees', tableType: 'TABLE', rowCount: 42 },
            { tableName: 'revenue', tableType: 'TABLE', rowCount: 100 }
          ]);
        } else {
          req.flush([]);
        }
      });
    }
  }

  it('should support all 10 required query engines and MongoDB dialect', () => {
    const fixture = TestBed.createComponent(DataHubExplorerComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialRequests();

    const engineIds = comp.allDialects().map(d => d.id);
    expect(engineIds).toEqual(expect.arrayContaining([
      'POSTGRESQL', 'MYSQL', 'MSSQL', 'MONGODB',
      'HIVE', 'TRINO', 'IMPALA', 'SPARK_SQL',
      'CLICKHOUSE', 'ELASTICSEARCH'
    ]));

    const mongo = comp['dataHubService'].getDialect('MONGODB');
    expect(mongo.language).toBe('MONGODB');
    expect(mongo.keywords).toContain('$match');
    expect(mongo.keywords).toContain('$group');
  });

  it('should suggest tables after SELECT * FROM and columns after WHERE', () => {
    const fixture = TestBed.createComponent(DataHubExplorerComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialRequests();

    // Populate tables & selected table structure
    comp.activeDatabase.set('telecom');
    comp.tablesByDatabase.set({
      telecom: [
        { tableName: 'employees', tableType: 'TABLE', rowCount: 42 },
        { tableName: 'revenue', tableType: 'TABLE', rowCount: 100 }
      ]
    });
    comp.tableStructure.set({
      databaseName: 'telecom',
      tableName: 'employees',
      tableType: 'TABLE',
      rowCount: 42,
      columns: [
        { name: 'id', dataType: 'INTEGER', primaryKey: true, nullable: false },
        { name: 'department', dataType: 'VARCHAR(50)', primaryKey: false, nullable: true }
      ],
      indexes: [],
      sampleQuery: 'SELECT * FROM employees LIMIT 50;'
    });

    const mockTextarea = document.createElement('textarea');

    // 1. After SELECT * FROM -> suggests tables
    const fromQuery = 'SELECT * FROM ';
    mockTextarea.value = fromQuery;
    mockTextarea.selectionStart = fromQuery.length;
    comp.computeAutocomplete(fromQuery, mockTextarea);
    expect(comp.showAutocomplete()).toBe(true);
    expect(comp.suggestions().some(s => s.kind === 'table' && s.label === 'employees')).toBe(true);

    // 2. After SELECT * FROM employees WHERE -> suggests columns and operators
    const whereQuery = 'SELECT * FROM employees WHERE ';
    mockTextarea.value = whereQuery;
    mockTextarea.selectionStart = whereQuery.length;
    comp.computeAutocomplete(whereQuery, mockTextarea);
    expect(comp.showAutocomplete()).toBe(true);
    expect(comp.suggestions().some(s => s.kind === 'column' && s.label === 'department')).toBe(true);
    expect(comp.suggestions().some(s => s.kind === 'operator')).toBe(true);
  });

  it('should support multi-tab queries, formatting, and results sorting/filtering', () => {
    const fixture = TestBed.createComponent(DataHubExplorerComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialRequests();

    expect(comp.tabs().length).toBe(1);
    comp.addTab();
    expect(comp.tabs().length).toBe(2);

    comp.onEditorInput('select id, name from employees where id > 1');
    comp.formatActiveQuery();
    expect(comp.activeTab().queryText).toContain('SELECT id, name\nFROM employees\nWHERE id > 1');

    // Populate sample result and verify sort & filter
    comp['updateActiveTab'](t => ({
      ...t,
      result: {
        executionId: 'e1',
        engineType: 'POSTGRESQL',
        queryLanguage: 'SQL',
        databaseName: 'telecom',
        columns: ['id', 'name'],
        rows: [
          { id: 2, name: 'Zara' },
          { id: 1, name: 'Alice' }
        ],
        rowCount: 2,
        totalRows: 2,
        page: 0,
        pageSize: 100,
        hasMore: false,
        durationMs: 12
      }
    }));

    comp.toggleSort('id');
    expect(comp.processedRows()[0]['id']).toBe(1);
    comp.resultSearch.set('zara');
    expect(comp.processedRows().length).toBe(1);
    expect(comp.processedRows()[0]['name']).toBe('Zara');
  });
});

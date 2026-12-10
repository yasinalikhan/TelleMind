import { Component, OnInit, inject, signal, computed, input, output, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import {
  DatasourceService,
  DataSourceConfig,
  DbTestResult,
  EngineType
} from '../../../core/services/datasource.service';
import {
  DataHubService,
  DatabaseInfo,
  TableSummary,
  TableSchemaDetail,
  QueryExecutionResult,
  QueryValidationResult,
  QueryHistoryEntry,
  EngineDialect
} from '../../../core/services/datahub.service';
import { QueryService, SavedQuery } from '../../../core/services/query.service';
import { CustomDataset } from '../../../core/services/dataset.service';
import { A2UIComponent } from '../../../core/models/a2ui.model';
import { ChartComponent } from '../a2ui-chart/chart.component';
import { TableComponent } from '../a2ui-table/table.component';
import { KpiComponent } from '../a2ui-kpi/kpi.component';
import { WidgetCustomizerComponent, CHART_TYPE_OPTIONS } from '../widget-customizer/widget-customizer.component';

export interface QueryTab {
  id: string;
  title: string;
  connectionId: number | null;
  databaseName: string;
  queryText: string;
  isRunning: boolean;
  executionId: string | null;
  result: QueryExecutionResult | null;
  error: string | null;
  validation: QueryValidationResult | null;
  page: number;
  pageSize: number;
}

export interface ExplorerSuggestion {
  label: string;
  kind: 'keyword' | 'table' | 'column' | 'database' | 'func' | 'operator' | 'history';
  detail: string;
  insertText?: string;
}

@Component({
  selector: 'app-datahub-explorer',
  standalone: true,
  imports: [CommonModule, FormsModule, ChartComponent, TableComponent, KpiComponent, WidgetCustomizerComponent],
  templateUrl: './datahub-explorer.component.html',
  styleUrl: './datahub-explorer.component.css'
})
export class DataHubExplorerComponent implements OnInit {
  protected readonly datasourceService = inject(DatasourceService);
  protected readonly dataHubService = inject(DataHubService);
  protected readonly queryService = inject(QueryService);
  private readonly sanitizer = inject(DomSanitizer);

  // Inputs / Outputs for integrating with existing Custom Datasets & Toast notifications in App
  datasets = input<CustomDataset[]>([]);
  activePreviewDataset = input<CustomDataset | null>(null);
  previewRows = input<any[]>([]);
  previewColumns = input<string[]>([]);

  notify = output<{ type: 'success' | 'error' | 'info'; text: string }>();
  preloadDataset = output<void>();
  uploadCsv = output<any>();
  previewCustomDataset = output<CustomDataset>();
  closeCustomDatasetPreview = output<void>();
  deleteCustomDataset = output<{ ds: CustomDataset; event: MouseEvent }>();
  pinWidget = output<A2UIComponent>();
  saveAsView = output<{
    name: string;
    queryText: string;
    queryType: string;
    sourceType: 'DATAHUB';
    connectionId?: number | null;
    connectionName?: string;
    databaseName?: string;
    engineType?: string;
    chartType?: string;
    widgetConfig?: string;
  }>();

  @ViewChild('editorTextarea') editorTextareaRef?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('editorHighlight') editorHighlightRef?: ElementRef<HTMLPreElement>;
  @ViewChild('editorGutter') editorGutterRef?: ElementRef<HTMLDivElement>;

  // Layout Panel Visibility
  showExplorerSidebar = signal<boolean>(true);
  showStructurePanel = signal<boolean>(true);
  structureTab = signal<'structure' | 'preview'>('structure');
  bottomTab = signal<'results' | 'history' | 'saved'>('results');

  // Panel 1: Explorer state
  selectedConnectionId = signal<number | null>(null);
  databases = signal<DatabaseInfo[]>([]);
  expandedDatabases = signal<Record<string, boolean>>({});
  tablesByDatabase = signal<Record<string, TableSummary[]>>({});
  activeDatabase = signal<string>('');
  explorerSearch = signal<string>('');
  loadingDatabases = signal<boolean>(false);
  loadingTablesForDb = signal<string | null>(null);

  // Panel 2: Table Structure & Preview state
  selectedTable = signal<{ database: string; table: TableSummary } | null>(null);
  tableStructure = signal<TableSchemaDetail | null>(null);
  loadingStructure = signal<boolean>(false);
  columnFilter = signal<string>('');
  tablePreviewResult = signal<QueryExecutionResult | null>(null);
  loadingPreview = signal<boolean>(false);
  previewPage = signal<number>(0);

  // Panel 3: Multi-tab Query Editor
  tabs = signal<QueryTab[]>([
    {
      id: 'tab_1',
      title: 'Query 1',
      connectionId: null,
      databaseName: '',
      queryText: 'SELECT * FROM revenue LIMIT 50;',
      isRunning: false,
      executionId: null,
      result: null,
      error: null,
      validation: null,
      page: 0,
      pageSize: 100
    }
  ]);
  activeTabId = signal<string>('tab_1');
  private tabCounter = 1;
  private activeSubscriptions = new Map<string, Subscription>();

  // Autocomplete State
  showAutocomplete = signal<boolean>(false);
  suggestions = signal<ExplorerSuggestion[]>([]);
  activeSuggestionIdx = signal<number>(0);
  private wordStartIdx = 0;
  private wordPrefix = '';

  // Results Grid Interactive State
  resultSearch = signal<string>('');
  sortColumn = signal<string | null>(null);
  sortAsc = signal<boolean>(true);
  columnFilters = signal<Record<string, string>>({});
  showColumnFilterRow = signal<boolean>(false);
  columnWidths = signal<Record<string, number>>({});
  selectedRowIndices = signal<Set<number>>(new Set());
  exportMenuOpen = signal<boolean>(false);
  exportScope = signal<'PAGE' | 'ALL' | 'SELECTED'>('PAGE');

  // Results Visualization & Customization State
  resultsViewMode = signal<'table' | 'chart' | 'kpi'>('table');
  readonly chartTypeOptions = CHART_TYPE_OPTIONS;
  visualOverrides = signal<Record<string, any>>({});
  customizerTarget = signal<A2UIComponent | null>(null);

  // Resizing Column State
  private resizingCol: string | null = null;
  private resizeStartX = 0;
  private resizeStartWidth = 140;

  // History & Saved Queries Filter State
  historyStatusFilter = signal<string>('ALL');
  historySearch = signal<string>('');
  savedFolderFilter = signal<string>('ALL');
  savedSearch = signal<string>('');

  // Save / Edit Saved Query Modal
  showSaveModal = signal<boolean>(false);
  editingSavedQueryId = signal<number | null>(null);
  saveFormTitle = signal<string>('');
  saveFormDescription = signal<string>('');
  saveFormFolder = signal<string>('Default');
  saveFormShared = signal<boolean>(false);
  saveFormSharedWith = signal<string>('*');

  // Connection Management Modal
  showConnectionModal = signal<boolean>(false);
  editingConnId = signal<number | null>(null);
  connName = signal<string>('');
  connEngine = signal<EngineType>('POSTGRESQL');
  connHost = signal<string>('localhost');
  connPort = signal<number>(5432);
  connDatabase = signal<string>('telemind');
  connUsername = signal<string>('postgres');
  connPassword = signal<string>('');
  connJdbcUrl = signal<string>('');
  connReadOnly = signal<boolean>(true);
  connSslEnabled = signal<boolean>(false);
  connExtraParams = signal<string>('');
  connTestResult = signal<DbTestResult | null>(null);
  isSavingConn = signal<boolean>(false);

  // Computed values
  activeTab = computed<QueryTab>(() => {
    const all = this.tabs();
    return all.find(t => t.id === this.activeTabId()) || all[0];
  });

  selectedConnection = computed<DataSourceConfig | null>(() => {
    const id = this.activeTab()?.connectionId ?? this.selectedConnectionId();
    if (!id) return this.datasourceService.dataSources()[0] || null;
    return this.datasourceService.dataSources().find(d => d.id === id) || null;
  });

  activeDialect = computed<EngineDialect>(() => {
    return this.dataHubService.getDialect(this.selectedConnection()?.dbType);
  });

  allDialects = computed<EngineDialect[]>(() => this.dataHubService.getAllDialects());

  lineNumbers = computed<number[]>(() => {
    const text = this.activeTab()?.queryText || '';
    const lines = text.split('\n').length;
    return Array.from({ length: Math.max(1, lines) }, (_, i) => i + 1);
  });

  highlightedHtml = computed<SafeHtml>(() => {
    const text = this.activeTab()?.queryText || '';
    const dialect = this.activeDialect();
    return this.sanitizer.bypassSecurityTrustHtml(this.highlightCode(text, dialect));
  });

  filteredColumns = computed(() => {
    const detail = this.tableStructure();
    if (!detail) return [];
    const q = this.columnFilter().trim().toLowerCase();
    if (!q) return detail.columns;
    return detail.columns.filter(
      c => c.name.toLowerCase().includes(q) || c.dataType.toLowerCase().includes(q)
    );
  });

  filteredDatabases = computed(() => {
    const q = this.explorerSearch().trim().toLowerCase();
    const dbs = this.databases();
    if (!q) return dbs;
    return dbs.filter(db => {
      if (db.name.toLowerCase().includes(q)) return true;
      const tbls = this.tablesByDatabase()[db.name] || [];
      return tbls.some(t => t.tableName.toLowerCase().includes(q));
    });
  });

  processedRows = computed<Array<Record<string, any> & { __origIdx: number }>>(() => {
    const res = this.activeTab()?.result;
    if (!res || !res.rows) return [];
    let rows: Array<Record<string, any> & { __origIdx: number }> =
      res.rows.map((r, originalIndex) => ({ ...r, __origIdx: originalIndex }));

    const globalQ = this.resultSearch().trim().toLowerCase();
    const colFilters = this.columnFilters();

    if (globalQ) {
      rows = rows.filter(row =>
        res.columns.some(col => {
          const v = row[col];
          return v !== null && v !== undefined && String(v).toLowerCase().includes(globalQ);
        })
      );
    }

    for (const [col, filterVal] of Object.entries(colFilters)) {
      const f = filterVal.trim().toLowerCase();
      if (f) {
        rows = rows.filter(row => {
          const v = row[col];
          return v !== null && v !== undefined && String(v).toLowerCase().includes(f);
        });
      }
    }

    const sCol = this.sortColumn();
    if (sCol) {
      const asc = this.sortAsc();
      rows = [...rows].sort((a, b) => {
        const va = a[sCol];
        const vb = b[sCol];
        if (va == null && vb == null) return 0;
        if (va == null) return asc ? -1 : 1;
        if (vb == null) return asc ? 1 : -1;
        if (typeof va === 'number' && typeof vb === 'number') {
          return asc ? va - vb : vb - va;
        }
        return asc
          ? String(va).localeCompare(String(vb))
          : String(vb).localeCompare(String(va));
      });
    }

    return rows;
  });

  savedFolders = computed<string[]>(() => {
    const folders = new Set<string>(['Default']);
    for (const q of this.queryService.savedQueries()) {
      folders.add(q.folder || 'Default');
    }
    return Array.from(folders);
  });

  filteredSavedQueries = computed<SavedQuery[]>(() => {
    const folder = this.savedFolderFilter();
    const q = this.savedSearch().trim().toLowerCase();
    return this.queryService.savedQueries().filter(item => {
      const itemFolder = item.folder || 'Default';
      if (folder !== 'ALL' && itemFolder !== folder) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.queryText.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });
  });

  filteredHistory = computed<QueryHistoryEntry[]>(() => {
    const status = this.historyStatusFilter();
    const q = this.historySearch().trim().toLowerCase();
    return this.dataHubService.history().filter(h => {
      if (status !== 'ALL' && h.status !== status) return false;
      if (!q) return true;
      return (
        h.queryText.toLowerCase().includes(q) ||
        (h.connectionName || '').toLowerCase().includes(q) ||
        (h.databaseName || '').toLowerCase().includes(q)
      );
    });
  });

  ngOnInit(): void {
    this.datasourceService.fetchEngines().subscribe({ error: () => {} });
    this.datasourceService.fetchDataSources().subscribe({
      next: (list) => {
        if (list.length > 0 && !this.selectedConnectionId()) {
          this.selectConnection(list[0]);
        }
      },
      error: () => {}
    });
    this.dataHubService.loadHistory().subscribe({ error: () => {} });
    this.queryService.loadQueries();
  }

  // ==========================================
  // PANEL 1: CONNECTION & DATABASE EXPLORER
  // ==========================================
  selectConnection(conn: DataSourceConfig): void {
    if (!conn.id) return;
    this.selectedConnectionId.set(conn.id);
    this.datasourceService.activeDataSource.set(conn);
    this.activeDatabase.set(conn.databaseName || '');
    this.selectedTable.set(null);
    this.tableStructure.set(null);

    // Bind active editor tab to this connection
    const dialect = this.dataHubService.getDialect(conn.dbType);
    this.updateActiveTab(tab => ({
      ...tab,
      connectionId: conn.id!,
      databaseName: conn.databaseName || '',
      queryText: tab.queryText.trim() === '' || tab.queryText === 'SELECT * FROM revenue LIMIT 50;'
        ? dialect.sampleQuery
        : tab.queryText,
      validation: null
    }));

    this.loadDatabasesForConnection(conn.id, conn.databaseName);
  }

  loadDatabasesForConnection(connectionId: number, defaultDb?: string): void {
    this.loadingDatabases.set(true);
    this.databases.set([]);
    this.dataHubService.listDatabases(connectionId).subscribe({
      next: (dbs) => {
        this.databases.set(dbs);
        this.loadingDatabases.set(false);
        const target = dbs.find(d => d.active)?.name || defaultDb || dbs[0]?.name;
        if (target) {
          this.activeDatabase.set(target);
          this.expandedDatabases.set({ [target]: true });
          this.loadTablesForDatabase(connectionId, target);
        }
      },
      error: (err) => {
        this.loadingDatabases.set(false);
        if (defaultDb) {
          this.databases.set([{ name: defaultDb, engine: this.selectedConnection()?.dbType || 'SQL', active: true }]);
          this.expandedDatabases.set({ [defaultDb]: true });
        }
        this.emitToast('error', err.error?.error || 'Could not list databases for this connection.');
      }
    });
  }

  toggleDatabase(dbName: string): void {
    const connId = this.selectedConnectionId();
    if (!connId) return;
    const isExpanded = !!this.expandedDatabases()[dbName];
    this.expandedDatabases.update(m => ({ ...m, [dbName]: !isExpanded }));
    this.switchDatabase(dbName);
    if (!isExpanded && !this.tablesByDatabase()[dbName]) {
      this.loadTablesForDatabase(connId, dbName);
    }
  }

  switchDatabase(dbName: string): void {
    this.activeDatabase.set(dbName);
    this.updateActiveTab(tab => ({ ...tab, databaseName: dbName }));
    const connId = this.selectedConnectionId();
    if (connId && !this.tablesByDatabase()[dbName]) {
      this.loadTablesForDatabase(connId, dbName);
    }
  }

  loadTablesForDatabase(connectionId: number, dbName: string): void {
    this.loadingTablesForDb.set(dbName);
    this.dataHubService.listTables(connectionId, dbName).subscribe({
      next: (tables) => {
        this.tablesByDatabase.update(map => ({ ...map, [dbName]: tables }));
        this.loadingTablesForDb.set(null);
      },
      error: (err) => {
        this.loadingTablesForDb.set(null);
        this.emitToast('error', err.error?.error || `Failed to load tables for ${dbName}`);
      }
    });
  }

  filteredTablesForDb(dbName: string): TableSummary[] {
    const list = this.tablesByDatabase()[dbName] || [];
    const q = this.explorerSearch().trim().toLowerCase();
    if (!q || dbName.toLowerCase().includes(q)) return list;
    return list.filter(t => t.tableName.toLowerCase().includes(q));
  }

  // ==========================================
  // PANEL 2: TABLE STRUCTURE EXPLORER
  // ==========================================
  selectTable(dbName: string, tbl: TableSummary): void {
    const connId = this.selectedConnectionId();
    if (!connId) return;
    this.selectedTable.set({ database: dbName, table: tbl });
    this.showStructurePanel.set(true);
    this.structureTab.set('structure');
    this.loadingStructure.set(true);
    this.tableStructure.set(null);
    this.tablePreviewResult.set(null);

    this.dataHubService.describeTable(connId, dbName, tbl.tableName).subscribe({
      next: (detail) => {
        this.tableStructure.set(detail);
        this.loadingStructure.set(false);
        // Auto-generate basic SELECT / find query in active tab
        if (detail.sampleQuery) {
          this.updateActiveTab(tab => ({
            ...tab,
            connectionId: connId,
            databaseName: dbName,
            queryText: detail.sampleQuery
          }));
        }
      },
      error: (err) => {
        this.loadingStructure.set(false);
        this.emitToast('error', err.error?.error || `Failed to describe ${tbl.tableName}`);
      }
    });
  }

  openTablePreview(page = 0): void {
    const sel = this.selectedTable();
    const connId = this.selectedConnectionId();
    if (!sel || !connId) return;
    this.structureTab.set('preview');
    this.loadingPreview.set(true);
    this.previewPage.set(page);

    this.dataHubService.previewTable(connId, sel.database, sel.table.tableName, page, 25).subscribe({
      next: (res) => {
        this.tablePreviewResult.set(res);
        this.loadingPreview.set(false);
      },
      error: (err) => {
        this.loadingPreview.set(false);
        this.emitToast('error', err.error?.error || 'Preview failed');
      }
    });
  }

  insertGeneratedSelect(): void {
    const detail = this.tableStructure();
    if (!detail) return;
    const connId = this.selectedConnectionId();
    const cols = detail.columns.slice(0, 8).map(c => c.name).join(', ');
    const dialect = this.activeDialect();
    let generated = detail.sampleQuery;
    if (dialect.language === 'SQL' && cols) {
      generated = dialect.id === 'MSSQL'
        ? `SELECT TOP 50 ${cols} FROM ${detail.tableName};`
        : `SELECT ${cols}\nFROM ${detail.tableName}\nLIMIT 50;`;
    }
    this.updateActiveTab(tab => ({
      ...tab,
      connectionId: connId,
      databaseName: detail.databaseName,
      queryText: generated
    }));
  }

  copyText(text: string, label = 'Copied'): void {
    navigator.clipboard?.writeText(text).then(() => {
      this.emitToast('info', `${label}: ${text.length > 40 ? text.slice(0, 40) + '...' : text}`);
    }).catch(() => {});
  }

  copyAllColumns(): void {
    const cols = this.filteredColumns().map(c => c.name).join(', ');
    if (cols) this.copyText(cols, 'Copied columns');
  }

  // ==========================================
  // PANEL 3: MULTI-TAB QUERY EDITOR & EXECUTION
  // ==========================================
  addTab(): void {
    this.tabCounter++;
    const conn = this.selectedConnection();
    const dialect = this.dataHubService.getDialect(conn?.dbType);
    const id = `tab_${Date.now()}_${this.tabCounter}`;
    const newTab: QueryTab = {
      id,
      title: `Query ${this.tabCounter}`,
      connectionId: conn?.id ?? null,
      databaseName: this.activeDatabase() || conn?.databaseName || '',
      queryText: dialect.sampleQuery,
      isRunning: false,
      executionId: null,
      result: null,
      error: null,
      validation: null,
      page: 0,
      pageSize: 100
    };
    this.tabs.update(list => [...list, newTab]);
    this.activeTabId.set(id);
  }

  closeTab(tabId: string, event: MouseEvent): void {
    event.stopPropagation();
    const sub = this.activeSubscriptions.get(tabId);
    if (sub) {
      sub.unsubscribe();
      this.activeSubscriptions.delete(tabId);
    }
    const remaining = this.tabs().filter(t => t.id !== tabId);
    if (remaining.length === 0) {
      this.addTab();
      return;
    }
    this.tabs.set(remaining);
    if (this.activeTabId() === tabId) {
      this.activeTabId.set(remaining[remaining.length - 1].id);
    }
  }

  selectTab(tabId: string): void {
    this.activeTabId.set(tabId);
    const tab = this.tabs().find(t => t.id === tabId);
    if (tab?.connectionId) {
      this.selectedConnectionId.set(tab.connectionId);
      if (tab.databaseName) this.activeDatabase.set(tab.databaseName);
    }
    this.resetGridState();
  }

  renameTab(tab: QueryTab): void {
    const next = prompt('Rename query tab:', tab.title);
    if (next && next.trim()) {
      this.tabs.update(list => list.map(t => t.id === tab.id ? { ...t, title: next.trim() } : t));
    }
  }

  onTabConnectionChange(connIdRaw: string): void {
    const connId = Number(connIdRaw);
    const conn = this.datasourceService.dataSources().find(d => d.id === connId);
    if (!conn) return;
    this.selectConnection(conn);
  }

  onTabDatabaseChange(dbName: string): void {
    this.switchDatabase(dbName);
  }

  onEditorInput(value: string, textarea?: HTMLTextAreaElement): void {
    this.updateActiveTab(tab => ({ ...tab, queryText: value, validation: null }));
    this.syncScroll();
    if (textarea) {
      this.computeAutocomplete(value, textarea);
    }
  }

  onEditorKeyDown(event: KeyboardEvent, textarea?: HTMLTextAreaElement): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      this.showAutocomplete.set(false);
      this.executeActiveQuery(0);
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === ' ') {
      event.preventDefault();
      if (textarea) this.computeAutocomplete(this.activeTab().queryText, textarea, true);
      return;
    }

    if (!this.showAutocomplete()) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeSuggestionIdx.set((this.activeSuggestionIdx() + 1) % this.suggestions().length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const len = this.suggestions().length;
      this.activeSuggestionIdx.set((this.activeSuggestionIdx() - 1 + len) % len);
    } else if (event.key === 'Tab' || event.key === 'Enter') {
      event.preventDefault();
      const sel = this.suggestions()[this.activeSuggestionIdx()];
      if (sel && textarea) {
        this.applySuggestion(sel, textarea);
      }
    } else if (event.key === 'Escape') {
      this.showAutocomplete.set(false);
    }
  }

  syncScroll(): void {
    const ta = this.editorTextareaRef?.nativeElement;
    const hl = this.editorHighlightRef?.nativeElement;
    const gut = this.editorGutterRef?.nativeElement;
    if (!ta) return;
    if (hl) {
      hl.scrollTop = ta.scrollTop;
      hl.scrollLeft = ta.scrollLeft;
    }
    if (gut) {
      gut.scrollTop = ta.scrollTop;
    }
  }

  computeAutocomplete(val: string, textarea: HTMLTextAreaElement, forceShow = false): void {
    const cursor = textarea.selectionStart || 0;
    const textBefore = val.slice(0, cursor);
    const match = textBefore.match(/([a-zA-Z0-9_.$]+)$/);
    const prefix = match ? match[1] : '';

    if (!forceShow && prefix.length < 1 && !/\b(FROM|JOIN|WHERE|SELECT|ORDER BY|GROUP BY)\s+$/i.test(textBefore)) {
      this.showAutocomplete.set(false);
      return;
    }

    this.wordPrefix = prefix;
    this.wordStartIdx = cursor - prefix.length;
    const lowerPrefix = prefix.toLowerCase();
    const dialect = this.activeDialect();

    // Determine context from clause before cursor
    const upperBefore = textBefore.toUpperCase();
    const lastClauseMatch = upperBefore.match(/.*?\b(SELECT|FROM|JOIN|WHERE|GROUP BY|ORDER BY|HAVING|ON)\b(?![\s\S]*\b(?:SELECT|FROM|JOIN|WHERE|GROUP BY|ORDER BY|HAVING|ON)\b)/);
    const currentClause = lastClauseMatch ? lastClauseMatch[1] : '';

    const items: ExplorerSuggestion[] = [];
    const seen = new Set<string>();
    const pushItem = (s: ExplorerSuggestion) => {
      const key = `${s.kind}:${s.label}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push(s);
      }
    };

    const currentDb = this.activeDatabase();
    const currentTables = this.tablesByDatabase()[currentDb] || [];
    const currentCols = this.tableStructure()?.columns || [];

    // 1. Contextual tables after FROM / JOIN
    if (currentClause === 'FROM' || currentClause === 'JOIN') {
      for (const tbl of currentTables) {
        if (!lowerPrefix || tbl.tableName.toLowerCase().includes(lowerPrefix)) {
          pushItem({ label: tbl.tableName, kind: 'table', detail: `${tbl.tableType} in ${currentDb}` });
        }
      }
      for (const db of this.databases()) {
        if (!lowerPrefix || db.name.toLowerCase().includes(lowerPrefix)) {
          pushItem({ label: db.name, kind: 'database', detail: 'Database' });
        }
      }
    }

    // 2. Contextual columns & operators after WHERE / SELECT / ORDER BY / GROUP BY / ON
    if (['WHERE', 'SELECT', 'ORDER BY', 'GROUP BY', 'HAVING', 'ON'].includes(currentClause)) {
      for (const col of currentCols) {
        if (!lowerPrefix || col.name.toLowerCase().includes(lowerPrefix)) {
          pushItem({ label: col.name, kind: 'column', detail: `${col.dataType}${col.primaryKey ? ' · PK' : ''}` });
        }
      }
      if (currentClause === 'WHERE' || currentClause === 'ON') {
        for (const op of dialect.operators) {
          if (!lowerPrefix || op.toLowerCase().startsWith(lowerPrefix)) {
            pushItem({ label: op, kind: 'operator', detail: 'Operator' });
          }
        }
      }
    }

    // 3. Always include matching columns, tables, databases, keywords, functions, and history
    for (const col of currentCols) {
      if (lowerPrefix && col.name.toLowerCase().startsWith(lowerPrefix)) {
        pushItem({ label: col.name, kind: 'column', detail: `${col.dataType}` });
      }
    }
    for (const tbl of currentTables) {
      if (lowerPrefix && tbl.tableName.toLowerCase().startsWith(lowerPrefix)) {
        pushItem({ label: tbl.tableName, kind: 'table', detail: tbl.tableType });
      }
    }
    for (const kw of dialect.keywords) {
      if (!lowerPrefix || kw.toLowerCase().startsWith(lowerPrefix)) {
        pushItem({ label: kw, kind: 'keyword', detail: `${dialect.label} Keyword` });
      }
    }
    for (const fn of dialect.functions) {
      if (!lowerPrefix || fn.toLowerCase().startsWith(lowerPrefix)) {
        pushItem({ label: fn, kind: 'func', detail: `${dialect.label} Function` });
      }
    }

    if (lowerPrefix.length >= 2) {
      for (const h of this.dataHubService.history().slice(0, 15)) {
        if (h.status === 'SUCCESS' && h.queryText.toLowerCase().includes(lowerPrefix)) {
          pushItem({
            label: h.queryText.length > 48 ? h.queryText.slice(0, 48) + '...' : h.queryText,
            kind: 'history',
            detail: `History (${h.durationMs}ms)`,
            insertText: h.queryText
          });
        }
      }
    }

    if (items.length > 0) {
      this.suggestions.set(items.slice(0, 12));
      this.activeSuggestionIdx.set(0);
      this.showAutocomplete.set(true);
    } else {
      this.showAutocomplete.set(false);
    }
  }

  applySuggestion(s: ExplorerSuggestion, textarea: HTMLTextAreaElement): void {
    const val = this.activeTab().queryText;
    if (s.kind === 'history' && s.insertText) {
      this.updateActiveTab(tab => ({ ...tab, queryText: s.insertText! }));
      this.showAutocomplete.set(false);
      return;
    }

    const before = val.slice(0, this.wordStartIdx);
    const after = val.slice(this.wordStartIdx + this.wordPrefix.length);
    const pad = s.kind === 'keyword' ? ' ' : '';
    const nextVal = before + s.label + pad + after;
    this.updateActiveTab(tab => ({ ...tab, queryText: nextVal }));
    this.showAutocomplete.set(false);

    setTimeout(() => {
      textarea.focus();
      const pos = before.length + s.label.length + pad.length;
      textarea.setSelectionRange(pos, pos);
    });
  }

  formatActiveQuery(): void {
    const dialect = this.activeDialect();
    const formatted = this.dataHubService.formatQuery(this.activeTab().queryText, dialect.language);
    this.updateActiveTab(tab => ({ ...tab, queryText: formatted }));
  }

  validateActiveQuery(): void {
    const tab = this.activeTab();
    const connId = tab.connectionId ?? this.selectedConnectionId();
    if (!connId) {
      this.emitToast('error', 'Select or add a database connection first.');
      return;
    }
    this.dataHubService.validateQuery(connId, tab.queryText).subscribe({
      next: (res) => {
        this.updateActiveTab(t => ({ ...t, validation: res }));
      },
      error: (err) => {
        this.updateActiveTab(t => ({
          ...t,
          validation: { valid: false, message: err.error?.message || 'Validation error' }
        }));
      }
    });
  }

  clearEditor(): void {
    this.updateActiveTab(tab => ({ ...tab, queryText: '', validation: null, error: null }));
  }

  insertMongoTemplate(kind: 'find' | 'aggregate' | 'count'): void {
    const tbl = this.selectedTable()?.table.tableName || 'subscribers';
    const query = switchMongoTemplate(kind, tbl);
    this.updateActiveTab(tab => ({ ...tab, queryText: query }));
  }

  executeActiveQuery(page = 0): void {
    const tab = this.activeTab();
    const connId = tab.connectionId ?? this.selectedConnectionId();
    if (!connId) {
      this.emitToast('error', 'Please select or create a database connection first.');
      this.openConnectionModal();
      return;
    }
    if (!tab.queryText.trim()) {
      this.emitToast('info', 'Enter a query to execute.');
      return;
    }

    // Cancel previous subscription for this tab if any
    this.activeSubscriptions.get(tab.id)?.unsubscribe();

    const execId = `exec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.bottomTab.set('results');
    this.resetGridState();
    this.updateActiveTab(t => ({
      ...t,
      isRunning: true,
      executionId: execId,
      error: null,
      validation: null,
      page
    }));

    const sub = this.dataHubService
      .executeQuery(connId, tab.databaseName || this.activeDatabase(), tab.queryText, page, tab.pageSize, execId)
      .subscribe({
        next: (res) => {
          this.updateActiveTab(t => ({
            ...t,
            isRunning: false,
            executionId: null,
            result: res,
            error: null
          }));
          this.dataHubService.loadHistory().subscribe({ error: () => {} });
        },
        error: (err) => {
          const msg = err.error?.error || err.message || 'Query execution failed.';
          this.updateActiveTab(t => ({
            ...t,
            isRunning: false,
            executionId: null,
            error: msg
          }));
          this.dataHubService.loadHistory().subscribe({ error: () => {} });
        }
      });

    this.activeSubscriptions.set(tab.id, sub);
  }

  stopActiveQuery(): void {
    const tab = this.activeTab();
    if (!tab.isRunning) return;
    if (tab.executionId) {
      this.dataHubService.stopQuery(tab.executionId).subscribe({ error: () => {} });
    }
    this.activeSubscriptions.get(tab.id)?.unsubscribe();
    this.activeSubscriptions.delete(tab.id);
    this.updateActiveTab(t => ({
      ...t,
      isRunning: false,
      executionId: null,
      error: 'Query execution stopped by user.'
    }));
    this.emitToast('info', 'Query execution stopped.');
  }

  changePageSize(sizeRaw: string): void {
    const size = Number(sizeRaw) || 100;
    this.updateActiveTab(t => ({ ...t, pageSize: size, page: 0 }));
    if (this.activeTab().result) {
      this.executeActiveQuery(0);
    }
  }

  // ==========================================
  // RESULTS GRID INTERACTIONS & EXPORT
  // ==========================================
  toggleSort(col: string): void {
    if (this.sortColumn() === col) {
      this.sortAsc.update(v => !v);
    } else {
      this.sortColumn.set(col);
      this.sortAsc.set(true);
    }
  }

  setColumnFilter(col: string, val: string): void {
    this.columnFilters.update(f => ({ ...f, [col]: val }));
  }

  clearGridFilters(): void {
    this.resultSearch.set('');
    this.columnFilters.set({});
    this.sortColumn.set(null);
  }

  toggleRowSelection(origIdx: number): void {
    this.selectedRowIndices.update(set => {
      const next = new Set(set);
      if (next.has(origIdx)) next.delete(origIdx);
      else next.add(origIdx);
      return next;
    });
  }

  toggleAllRows(): void {
    const rows = this.processedRows();
    const current = this.selectedRowIndices();
    if (rows.length > 0 && rows.every(r => current.has(r.__origIdx))) {
      this.selectedRowIndices.set(new Set());
    } else {
      this.selectedRowIndices.set(new Set(rows.map(r => r.__origIdx)));
    }
  }

  areAllRowsSelected(): boolean {
    const rows = this.processedRows();
    const current = this.selectedRowIndices();
    return rows.length > 0 && rows.every(r => current.has(r.__origIdx));
  }

  copyRow(row: Record<string, any>): void {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(row)) {
      if (k !== '__origIdx') clean[k] = v;
    }
    this.copyText(JSON.stringify(clean), 'Row copied as JSON');
  }

  startResize(col: string, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.resizingCol = col;
    this.resizeStartX = event.clientX;
    this.resizeStartWidth = this.columnWidths()[col] || 150;

    const onMove = (e: MouseEvent) => {
      if (!this.resizingCol) return;
      const delta = e.clientX - this.resizeStartX;
      const width = Math.max(80, Math.min(600, this.resizeStartWidth + delta));
      this.columnWidths.update(m => ({ ...m, [this.resizingCol!]: width }));
    };
    const onUp = () => {
      this.resizingCol = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  downloadResults(format: 'CSV' | 'XLSX' | 'JSON' | 'PDF'): void {
    const tab = this.activeTab();
    const res = tab.result;
    const connId = tab.connectionId ?? this.selectedConnectionId();
    if (!res || !connId) return;

    const scope = this.exportScope();
    let rowsToExport = res.rows;

    if (scope === 'SELECTED') {
      const sel = this.selectedRowIndices();
      rowsToExport = res.rows.filter((_, idx) => sel.has(idx));
      if (rowsToExport.length === 0) {
        this.emitToast('info', 'Select at least one row to export selected rows.');
        return;
      }
    }

    this.exportMenuOpen.set(false);
    this.dataHubService
      .exportResults(connId, tab.databaseName, tab.queryText, format, scope, res.columns, rowsToExport)
      .subscribe({
        next: (blob) => {
          const ext = format.toLowerCase();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `datahub-export-${Date.now()}.${ext}`;
          a.click();
          URL.revokeObjectURL(url);
          this.emitToast('success', `Exported ${scope.toLowerCase()} results as ${format}`);
        },
        error: (err) => {
          this.emitToast('error', err.error?.error || `Failed to export ${format}`);
        }
      });
  }

  // ==========================================
  // RESULTS CHART / TABLE VISUALIZATION & CUSTOMIZER
  // ==========================================
  activeResultColumns = computed<string[]>(() => {
    const res = this.activeTab()?.result;
    if (!res) return [];
    if (res.columns && res.columns.length > 0) return res.columns.filter(c => c !== 'tenant_id');
    if (res.rows && res.rows.length > 0) return Object.keys(res.rows[0]).filter(c => c !== 'tenant_id');
    return [];
  });

  activeResultNumericColumns = computed<string[]>(() => {
    const res = this.activeTab()?.result;
    if (!res || !res.rows || res.rows.length === 0) return [];
    const first = res.rows[0];
    return this.activeResultColumns().filter(c => typeof first[c] === 'number');
  });

  activeVisualComponent = computed<A2UIComponent | null>(() => {
    const tab = this.activeTab();
    const res = tab?.result;
    if (!res) return null;
    const cols = this.activeResultColumns();
    const nums = this.activeResultNumericColumns();
    const cats = cols.filter(c => !nums.includes(c) && c !== 'id');
    const defaultX = cats[0] || cols[0] || '';
    const defaultY = nums[0] || cols.find(c => c !== defaultX) || cols[0] || '';
    const overrides = this.visualOverrides();
    const mode = this.resultsViewMode();

    return {
      id: `datahub_${tab.id}_${mode}`,
      type: mode,
      props: {
        title: tab.title || 'DataHub Query Result',
        chartType: 'bar',
        xAxis: defaultX,
        yAxis: defaultY,
        labelKey: defaultX,
        valueKey: defaultY,
        columns: cols,
        allColumns: cols,
        numericColumns: nums,
        categoricalColumns: cats,
        data: res.rows || [],
        widgetHeight: 340,
        colSpan: 6,
        ...overrides
      }
    };
  });

  setResultsViewMode(mode: 'table' | 'chart' | 'kpi'): void {
    this.resultsViewMode.set(mode);
  }

  setDataHubChartType(chartType: string): void {
    this.resultsViewMode.set('chart');
    this.visualOverrides.update(o => ({ ...o, chartType }));
  }

  setDataHubAxis(axis: 'x' | 'y', col: string): void {
    this.visualOverrides.update(o => axis === 'x'
      ? { ...o, xAxis: col, labelKey: col }
      : { ...o, yAxis: col, valueKey: col }
    );
  }

  openDataHubCustomizer(modeOverride?: 'table' | 'chart' | 'kpi'): void {
    if (modeOverride) {
      this.resultsViewMode.set(modeOverride);
    }
    const comp = this.activeVisualComponent();
    if (!comp) return;
    this.customizerTarget.set(comp);
  }

  applyDataHubCustomization(updated: A2UIComponent): void {
    const nextMode = (updated.type === 'table' || updated.type === 'kpi' || updated.type === 'chart') ? updated.type : 'chart';
    this.resultsViewMode.set(nextMode);
    const { data, ...restProps } = updated.props || {};
    this.visualOverrides.set(restProps);
    this.customizerTarget.set(null);
    this.emitToast('success', 'Visualization customized!');
  }

  pinDataHubWidgetToCanvas(comp?: A2UIComponent): void {
    const target = comp || this.activeVisualComponent();
    if (!target) return;
    const cloned: A2UIComponent = JSON.parse(JSON.stringify(target));
    cloned.id = `datahub_pin_${Date.now()}`;
    this.pinWidget.emit(cloned);
    this.customizerTarget.set(null);
  }

  requestSaveDataHubView(): void {
    const tab = this.activeTab();
    const conn = this.selectedConnection();
    const dialect = this.activeDialect();
    const vis = this.activeVisualComponent();
    let widgetConfigStr: string | undefined;
    if (vis) {
      const copy = JSON.parse(JSON.stringify(vis));
      if (copy.props?.data) {
        copy.props.data = copy.props.data.slice(0, 50);
      }
      widgetConfigStr = JSON.stringify(copy);
    }
    this.saveAsView.emit({
      name: tab.title || 'DataHub View',
      queryText: tab.queryText,
      queryType: dialect.language,
      sourceType: 'DATAHUB',
      connectionId: tab.connectionId ?? conn?.id ?? null,
      connectionName: conn?.name,
      databaseName: tab.databaseName || this.activeDatabase() || conn?.databaseName,
      engineType: conn?.dbType,
      chartType: this.resultsViewMode() === 'chart' ? (vis?.props?.chartType || 'bar') : this.resultsViewMode(),
      widgetConfig: widgetConfigStr
    });
  }

  loadAndRunFromView(view: {
    name?: string;
    queryText: string;
    connectionId?: number | null;
    databaseName?: string;
    widgetConfig?: string;
  }): void {
    if (view.connectionId) {
      const conn = this.datasourceService.dataSources().find(d => d.id === view.connectionId);
      if (conn) {
        this.selectConnection(conn);
      } else {
        this.selectedConnectionId.set(view.connectionId);
      }
    }
    this.updateActiveTab(t => ({
      ...t,
      title: view.name || t.title,
      connectionId: view.connectionId ?? t.connectionId,
      databaseName: view.databaseName || t.databaseName,
      queryText: view.queryText
    }));
    if (view.widgetConfig) {
      try {
        const parsed = JSON.parse(view.widgetConfig) as A2UIComponent;
        const mode = parsed.type === 'chart' || parsed.type === 'kpi' || parsed.type === 'table' ? parsed.type : 'table';
        this.resultsViewMode.set(mode);
        const { data, ...restProps } = parsed.props || {};
        this.visualOverrides.set(restProps);
      } catch {
        // Ignore invalid widgetConfig
      }
    }
    this.executeActiveQuery(0);
  }

  // ==========================================
  // HISTORY & SAVED QUERIES
  // ==========================================
  rerunHistory(item: QueryHistoryEntry, newTab = false): void {
    if (newTab) this.addTab();
    if (item.connectionId) {
      const conn = this.datasourceService.dataSources().find(d => d.id === item.connectionId);
      if (conn) this.selectedConnectionId.set(conn.id!);
    }
    this.updateActiveTab(t => ({
      ...t,
      connectionId: item.connectionId ?? t.connectionId,
      databaseName: item.databaseName || t.databaseName,
      queryText: item.queryText
    }));
    this.executeActiveQuery(0);
  }

  openSaveQueryModal(existing?: SavedQuery): void {
    if (existing) {
      this.editingSavedQueryId.set(existing.id || null);
      this.saveFormTitle.set(existing.title);
      this.saveFormDescription.set(existing.description || '');
      this.saveFormFolder.set(existing.folder || 'Default');
      this.saveFormShared.set(!!existing.shared);
      this.saveFormSharedWith.set(existing.sharedWith || '*');
    } else {
      this.editingSavedQueryId.set(null);
      this.saveFormTitle.set(this.activeTab().title || 'DataHub Query');
      this.saveFormDescription.set('');
      this.saveFormFolder.set('Default');
      this.saveFormShared.set(false);
      this.saveFormSharedWith.set('*');
    }
    this.showSaveModal.set(true);
  }

  confirmSaveQuery(): void {
    const title = this.saveFormTitle().trim();
    const tab = this.activeTab();
    if (!title || !tab.queryText.trim()) return;

    const payload: Partial<SavedQuery> = {
      title,
      queryText: tab.queryText,
      queryType: 'SQL',
      description: this.saveFormDescription().trim(),
      folder: this.saveFormFolder().trim() || 'Default',
      connectionId: tab.connectionId ?? this.selectedConnectionId(),
      databaseName: tab.databaseName || this.activeDatabase(),
      engineType: this.selectedConnection()?.dbType,
      shared: this.saveFormShared(),
      sharedWith: this.saveFormShared() ? this.saveFormSharedWith().trim() : ''
    };

    const editId = this.editingSavedQueryId();
    const obs = editId
      ? this.queryService.updateQuery(editId, payload)
      : this.queryService.saveQuery(payload);

    obs.subscribe({
      next: () => {
        this.showSaveModal.set(false);
        this.emitToast('success', editId ? `Updated "${title}"` : `Saved "${title}" to folder "${payload.folder}"`);
      },
      error: (err) => {
        this.emitToast('error', err.error?.error || 'Failed to save query.');
      }
    });
  }

  loadSavedQuery(q: SavedQuery, autoRun = false): void {
    if (q.connectionId) {
      const conn = this.datasourceService.dataSources().find(d => d.id === q.connectionId);
      if (conn) this.selectedConnectionId.set(conn.id!);
    }
    this.updateActiveTab(t => ({
      ...t,
      title: q.title,
      connectionId: q.connectionId ?? t.connectionId,
      databaseName: q.databaseName || t.databaseName,
      queryText: q.queryText
    }));
    if (autoRun) {
      this.executeActiveQuery(0);
    }
  }

  deleteSavedQuery(q: SavedQuery): void {
    if (!q.id || !confirm(`Delete saved query "${q.title}"?`)) return;
    this.queryService.deleteQuery(q.id).subscribe({
      next: () => this.emitToast('info', `Deleted "${q.title}"`),
      error: (err) => this.emitToast('error', err.error?.error || 'Failed to delete query.')
    });
  }

  // ==========================================
  // CONNECTION MANAGEMENT (ADD / EDIT / TEST / DELETE)
  // ==========================================
  openConnectionModal(conn?: DataSourceConfig): void {
    this.connTestResult.set(null);
    if (conn) {
      this.editingConnId.set(conn.id || null);
      this.connName.set(conn.name);
      this.connEngine.set(conn.dbType);
      this.connHost.set(conn.host);
      this.connPort.set(conn.port);
      this.connDatabase.set(conn.databaseName);
      this.connUsername.set(conn.username);
      this.connPassword.set(''); // Never prefill or expose password
      this.connJdbcUrl.set(conn.jdbcUrl || '');
      this.connReadOnly.set(conn.readOnly !== false);
      this.connSslEnabled.set(!!conn.sslEnabled);
      this.connExtraParams.set(conn.extraParams || '');
    } else {
      this.editingConnId.set(null);
      this.connName.set('');
      this.connEngine.set('POSTGRESQL');
      this.connHost.set('localhost');
      this.connPort.set(5432);
      this.connDatabase.set('telemind');
      this.connUsername.set('postgres');
      this.connPassword.set('');
      this.connJdbcUrl.set('');
      this.connReadOnly.set(true);
      this.connSslEnabled.set(false);
      this.connExtraParams.set('');
    }
    this.showConnectionModal.set(true);
  }

  onConnEngineChange(engineRaw: string): void {
    const engine = engineRaw as EngineType;
    this.connEngine.set(engine);
    const dialect = this.dataHubService.getDialect(engine);
    this.connPort.set(dialect.defaultPort);
    if (engine === 'ELASTICSEARCH') {
      this.connDatabase.set('default');
    } else if (engine === 'MONGODB' && this.connDatabase() === 'telemind') {
      this.connDatabase.set('admin');
    }
  }

  testConnModal(): void {
    this.connTestResult.set(null);
    this.datasourceService.testConnection(this.buildConnPayload()).subscribe({
      next: (res) => this.connTestResult.set(res),
      error: (err) => this.connTestResult.set({ success: false, message: err.error?.message || 'Test failed' })
    });
  }

  saveConnModal(): void {
    if (!this.connName().trim()) {
      this.emitToast('error', 'Connection name is required.');
      return;
    }
    this.isSavingConn.set(true);
    const payload = this.buildConnPayload();
    const editId = this.editingConnId();
    const obs = editId
      ? this.datasourceService.updateDataSource(editId, payload)
      : this.datasourceService.saveDataSource(payload);

    obs.subscribe({
      next: (saved) => {
        this.isSavingConn.set(false);
        this.showConnectionModal.set(false);
        this.selectConnection(saved);
        this.emitToast('success', editId ? `Updated connection "${saved.name}"` : `Added connection "${saved.name}"`);
      },
      error: (err) => {
        this.isSavingConn.set(false);
        this.emitToast('error', err.error?.error || 'Failed to save connection.');
      }
    });
  }

  deleteConn(conn: DataSourceConfig, event: MouseEvent): void {
    event.stopPropagation();
    if (!conn.id || !confirm(`Delete connection "${conn.name}"?`)) return;
    this.datasourceService.deleteDataSource(conn.id).subscribe({
      next: () => {
        if (this.selectedConnectionId() === conn.id) {
          const next = this.datasourceService.dataSources()[0] || null;
          if (next) this.selectConnection(next);
          else {
            this.selectedConnectionId.set(null);
            this.databases.set([]);
          }
        }
        this.emitToast('info', `Removed "${conn.name}"`);
      }
    });
  }

  private buildConnPayload(): Partial<DataSourceConfig> {
    return {
      name: this.connName().trim(),
      dbType: this.connEngine(),
      host: this.connHost().trim(),
      port: Number(this.connPort()) || 5432,
      databaseName: this.connDatabase().trim() || 'default',
      username: this.connUsername().trim(),
      password: this.connPassword(),
      jdbcUrl: this.connJdbcUrl().trim() || undefined,
      readOnly: this.connReadOnly(),
      sslEnabled: this.connSslEnabled(),
      extraParams: this.connExtraParams().trim() || undefined
    };
  }

  // ==========================================
  // HELPERS
  // ==========================================
  private updateActiveTab(updater: (tab: QueryTab) => QueryTab): void {
    const id = this.activeTabId();
    this.tabs.update(list => list.map(t => (t.id === id ? updater(t) : t)));
  }

  private resetGridState(): void {
    this.resultSearch.set('');
    this.columnFilters.set({});
    this.sortColumn.set(null);
    this.selectedRowIndices.set(new Set());
  }

  private emitToast(type: 'success' | 'error' | 'info', text: string): void {
    this.notify.emit({ type, text });
  }

  getEngineIcon(dbType?: string): string {
    return this.dataHubService.getDialect(dbType).icon;
  }

  getEngineLabel(dbType?: string): string {
    return this.dataHubService.getDialect(dbType).label;
  }

  getTableIcon(tableType?: string): string {
    const t = (tableType || '').toUpperCase();
    if (t === 'VIEW') return '👁️';
    if (t === 'COLLECTION') return '🍃';
    if (t === 'INDEX') return '🔍';
    return '📊';
  }

  private highlightCode(code: string, dialect: EngineDialect): string {
    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const kwSet = new Set(
      dialect.keywords
        .flatMap(k => k.split(/\s+/))
        .map(k => k.replace(/[^a-zA-Z0-9_$]/g, '').toUpperCase())
        .filter(Boolean)
    );
    const fnSet = new Set(
      dialect.functions
        .map(f => f.replace(/\(.*\)$/, '').replace(/[^a-zA-Z0-9_$]/g, '').toUpperCase())
        .filter(Boolean)
    );

    // Tokenize comments, strings, numbers, identifiers/keywords in a single safe pass
    const tokenRegex = /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:\\.|[^"])*"|\$[a-zA-Z_][a-zA-Z0-9_]*|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_][a-zA-Z0-9_]*\b)/g;

    return escaped.replace(tokenRegex, (token) => {
      if (token.startsWith('--') || token.startsWith('/*')) {
        return `<span class="hl-comment">${token}</span>`;
      }
      if (token.startsWith('\'') || token.startsWith('"')) {
        return `<span class="hl-str">${token}</span>`;
      }
      if (token.startsWith('$')) {
        return `<span class="hl-op">${token}</span>`;
      }
      if (/^\d/.test(token)) {
        return `<span class="hl-num">${token}</span>`;
      }
      const upper = token.toUpperCase();
      if (kwSet.has(upper)) {
        return `<span class="hl-kw">${token}</span>`;
      }
      if (fnSet.has(upper)) {
        return `<span class="hl-fn">${token}</span>`;
      }
      return token;
    }) + (code.endsWith('\n') ? ' ' : '');
  }
}

function switchMongoTemplate(kind: 'find' | 'aggregate' | 'count', col: string): string {
  if (kind === 'aggregate') {
    return `db.${col}.aggregate([\n  { "$match": {} },\n  { "$group": { "_id": "$status", "count": { "$sum": 1 } } },\n  { "$sort": { "count": -1 } }\n])`;
  }
  if (kind === 'count') {
    return `db.${col}.countDocuments({})`;
  }
  return `db.${col}.find({}).limit(50)`;
}

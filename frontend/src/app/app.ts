import { Component, OnInit, OnDestroy, inject, signal, effect, HostListener, computed, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DashboardService, DashboardConfig } from './core/services/dashboard.service';
import { ViewService, AnalyticsView, ViewStatus } from './core/services/view.service';
import { AiService } from './core/services/ai.service';
import { A2UIRegistryService } from './core/services/a2ui-registry.service';
import { A2UIValidationService } from './core/services/a2ui-validation.service';
import { A2UIActionService } from './core/services/a2ui-action.service';
import { A2UIResponse, A2UIComponent } from './core/models/a2ui.model';
import { DatasetService, CustomDataset } from './core/services/dataset.service';
import { QueryService, SavedQuery } from './core/services/query.service';
import { ChartComponent } from './shared/components/a2ui-chart/chart.component';
import { GoogleMapComponent } from './shared/components/a2ui-google-map/google-map.component';
import { LinkAnalysisComponent } from './shared/components/a2ui-link-analysis/link-analysis.component';
import { TableComponent } from './shared/components/a2ui-table/table.component';
import { KpiComponent } from './shared/components/a2ui-kpi/kpi.component';
import { MapComponent } from './shared/components/a2ui-map/map.component';
import { SemanticService, MetricDefinition } from './core/services/semantic.service';
import { AutonomousService, TelcoAnomaly, TelcoActionOption, ActionExecutionRecord } from './core/services/autonomous.service';
import { DatasourceService, DataSourceConfig, DiscoveredTable, DbTestResult, EngineType } from './core/services/datasource.service';
import { ENGINE_DIALECTS } from './core/services/datahub.service';
import { DataHubExplorerComponent } from './shared/components/datahub-explorer/datahub-explorer.component';
import { WidgetCustomizerComponent, CHART_TYPE_OPTIONS } from './shared/components/widget-customizer/widget-customizer.component';

export type StudioTab = 'canvas' | 'visual_gallery' | 'google_maps' | 'link_analysis' | 'data_hub' | 'ai_copilot' | 'views' | 'semantic_store' | 'autonomous_rca';

export interface SqlSuggestion {
  label: string;
  kind: 'keyword' | 'table' | 'column' | 'func';
  detail: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ChartComponent,
    GoogleMapComponent,
    LinkAnalysisComponent,
    TableComponent,
    KpiComponent,
    MapComponent,
    DataHubExplorerComponent,
    WidgetCustomizerComponent
  ],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  protected readonly dashboardService = inject(DashboardService);
  protected readonly viewService = inject(ViewService);
  protected readonly queryService = inject(QueryService);
  private readonly aiService = inject(AiService);
  private readonly registry = inject(A2UIRegistryService);
  private readonly validator = inject(A2UIValidationService);
  private readonly actionService = inject(A2UIActionService);
  private readonly datasetService = inject(DatasetService);
  protected readonly semanticService = inject(SemanticService);
  protected readonly autonomousService = inject(AutonomousService);
  protected readonly datasourceService = inject(DatasourceService);

  @ViewChild('sqlTextarea') sqlTextareaRef?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('canvasGrid') canvasGridRef?: ElementRef<HTMLDivElement>;
  @ViewChild(DataHubExplorerComponent) dataHubExplorerRef?: DataHubExplorerComponent;

  constructor() {
    effect(() => {
      const list = this.dashboardService.dashboards();
      if (list.length > 0 && !this.dashboardService.activeDashboard()) {
        setTimeout(() => {
          if (this.dashboardService.dashboards().length > 0 && !this.dashboardService.activeDashboard()) {
            this.dashboardService.restoreActiveWorkspace();
          }
        });
      }
    });
  }

  // Active Functionality Studio Tab
  activeStudioTab = signal<StudioTab>('canvas');

  // Autonomous NOC & RCA Signals
  selectedAnomalyFilter = signal<'ALL' | 'CRITICAL' | 'WARNING'>('ALL');

  criticalAnomalyCount = computed(() => {
    return this.autonomousService.anomalies().filter(a => a.severity === 'CRITICAL' && a.status === 'OPEN').length;
  });

  filteredAnomalies = computed(() => {
    const f = this.selectedAnomalyFilter();
    const list = this.autonomousService.anomalies();
    if (f === 'ALL') return list;
    return list.filter(a => a.severity === f);
  });

  // Presentation, Sidebar & Fullscreen Mode
  presentationMode = signal<boolean>(false);
  sidebarOpen = signal<boolean>(true);

  // Authentication & Customer Registration State
  username = signal('admin');
  password = signal('admin123');
  selectedTenant = signal(localStorage.getItem('tenantId') || 'tenant_1');
  authMode = signal<'login' | 'register'>('login');
  registerUsername = signal<string>('');
  registerPassword = signal<string>('');
  registerOrgName = signal<string>('');
  registerEmail = signal<string>('');

  // Bring Your Own Database (BYODB) Signals
  showDatabaseModal = signal<boolean>(false);
  dbFormName = signal<string>('Production Data Warehouse');
  dbFormType = signal<EngineType>('POSTGRESQL');
  dbFormHost = signal<string>('localhost');
  dbFormPort = signal<number>(5432);
  dbFormDatabase = signal<string>('telecom_dw');
  dbFormUsername = signal<string>('postgres');
  dbFormPassword = signal<string>('');
  dbFormJdbcUrl = signal<string>('');
  dbTestStatus = signal<DbTestResult | null>(null);
  isTestingDb = signal<boolean>(false);
  isSyncingTable = signal<string | null>(null);

  // AI Copilot Input Mode: 'sql' or 'natural'
  aiInputMode = signal<'natural' | 'sql'>('sql');

  // Natural Language & AI Signals
  queryText = signal('');
  sqlEditorValue = signal<string>('SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region ORDER BY amount DESC;');
  desiredVisualization = signal<string>('auto');
  showSql = signal(false);
  lastQueryResponse = signal<A2UIResponse | null>(null);
  readonly chartTypeOptions = CHART_TYPE_OPTIONS;

  // Interactive Widget Customizer Modal State (Chart & Table customization)
  customizingComponent = signal<{ comp: A2UIComponent; source: 'canvas' | 'copilot' } | null>(null);

  // SQL Keyword Autocomplete Signals
  showAutocomplete = signal<boolean>(false);
  sqlSuggestions = signal<SqlSuggestion[]>([]);
  activeSuggestionIndex = signal<number>(0);
  currentWordPrefix = '';
  wordStartIndex = 0;

  // Selected Widget for Sizing Controls (Width, Height, Layout)
  selectedWidgetId = signal<string | null>(null);

  // Workspace CRUD & Menu Signals
  newDashboardName = signal('');
  workspaceMenuOpen = signal<boolean>(false);
  hasUnsavedChanges = signal<boolean>(false);
  isSaving = signal<boolean>(false);
  showSaveAsModal = signal<boolean>(false);
  saveAsName = signal<string>('');
  toastMessage = signal<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  private toastTimeout: any = null;

  // Add Widget Modal & Gallery
  showAddWidgetModal = signal<boolean>(false);
  galleryCategory = signal<string>('all');

  // Drag and Drop tracking variables
  draggedIndex: number | null = null;
  dragOverIndex = signal<number | null>(null);

  // Save Query Modal Signals
  showSaveQueryModal = signal<boolean>(false);
  saveQueryTitle = signal<string>('');
  saveQueryCategory = signal<string>('Financial');
  saveQueryDesc = signal<string>('');
  savedQueriesDrawerOpen = signal<boolean>(false);

  // Save Generated Chart Modal Signals
  showSaveChartModal = signal<boolean>(false);
  chartToSave = signal<A2UIComponent | null>(null);
  chartCustomTitle = signal<string>('');
  chartTargetDashboardId = signal<number | 'active'>('active');
  chartTargetColSpan = signal<number>(6);
  chartTargetHeight = signal<number>(340);

  // Saved Views & Drafts Studio Signals
  viewStatusFilter = signal<'ALL' | 'SAVED' | 'DRAFT'>('ALL');
  viewSearchFilter = signal<string>('');
  expandedViewQueries = signal<Record<number, boolean>>({});
  showViewModal = signal<boolean>(false);
  editingViewId = signal<number | null>(null);
  viewFormName = signal<string>('');
  viewFormDesc = signal<string>('');
  viewFormQueryText = signal<string>('');
  viewFormQueryType = signal<string>('SQL');
  viewFormSourceType = signal<'AI_COPILOT' | 'DATAHUB' | 'CANVAS'>('AI_COPILOT');
  viewFormConnectionId = signal<number | null>(null);
  viewFormConnectionName = signal<string>('');
  viewFormDatabaseName = signal<string>('');
  viewFormEngineType = signal<string>('');
  viewFormChartType = signal<string>('bar');
  viewFormWidgetConfig = signal<string>('');
  isSavingView = signal<boolean>(false);

  filteredViews = computed<AnalyticsView[]>(() => {
    const status = this.viewStatusFilter();
    const q = this.viewSearchFilter().trim().toLowerCase();
    return this.viewService.views().filter(v => {
      if (status !== 'ALL' && v.status !== status) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        v.queryText.toLowerCase().includes(q) ||
        (v.connectionName || '').toLowerCase().includes(q) ||
        (v.chartType || '').toLowerCase().includes(q)
      );
    });
  });

  // Mouse Drag-Resize State for Dashboard Widgets
  resizingWidget = signal<{ compId: string; mode: 'width' | 'height' | 'both'; colSpan: number; height: number } | null>(null);
  private resizeMoveListener: ((e: MouseEvent) => void) | null = null;
  private resizeUpListener: ((e: MouseEvent) => void) | null = null;

  // Custom Datasets signals
  datasets = signal<CustomDataset[]>([]);
  activePreviewDataset = signal<CustomDataset | null>(null);
  activePreviewSchema = signal<Record<string, string>>({});
  previewRows = signal<any[]>([]);
  previewColumns = signal<string[]>([]);
  rawSqlConsoleInput = signal<string>('SELECT msisdn, region, plan, status, recharge_amount FROM subscriber ORDER BY recharge_amount DESC LIMIT 20;');

  // Sidebar collapsible section states
  workspaceOpen = signal(true);
  datasetsOpen = signal(true);
  aiOpen = signal(true);
  templatesOpen = signal(false);
  showNewWorkspace = signal(false);

  // SQL Autocomplete Dictionaries
  readonly sqlKeywords: string[] = [
    'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'RIGHT JOIN',
    'ON', 'AS', 'AND', 'OR', 'NOT', 'IN', 'BETWEEN', 'LIKE', 'IS NULL', 'IS NOT NULL', 'DESC', 'ASC', 'DISTINCT',
    'COUNT(*)', 'SUM()', 'AVG()', 'MAX()', 'MIN()', 'ROUND()', 'CURRENT_DATE', 'INTERVAL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END'
  ];

  readonly standardTables = [
    { name: 'subscriber', desc: 'Subscriber MSISDNs, plans, status & recharge amount' },
    { name: 'revenue', desc: 'Daily revenue records by date, region & service category' },
    { name: 'usage', desc: 'Cell tower telemetry, bandwidth MB & voice minutes' },
    { name: 'telecom_kpis', desc: 'Core SLA uptime, throughput & performance benchmarks' }
  ];

  readonly tableColumns: Record<string, string[]> = {
    subscriber: ['msisdn', 'region', 'plan', 'status', 'recharge_amount', 'signup_date', 'tenant_id'],
    revenue: ['date', 'region', 'amount', 'category', 'tenant_id'],
    usage: ['tower', 'region', 'data_mb', 'voice_minutes', 'timestamp', 'tenant_id'],
    telecom_kpis: ['kpi_name', 'category', 'metric_value', 'target_value', 'poor_threshold', 'fair_threshold', 'good_threshold', 'unit', 'status', 'recorded_date']
  };

  // 20+ Telecom Data Queries & Prompts Catalog
  readonly telecomPresets = [
    { icon: '📈', name: 'Revenue Trend (Line)', query: 'SELECT date, SUM(amount) AS amount FROM revenue GROUP BY date ORDER BY date', type: 'SQL', viz: 'line', desc: 'Daily revenue trajectory' },
    { icon: '📊', name: 'Regional Comparison (Bar)', query: 'SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region ORDER BY amount DESC', type: 'SQL', viz: 'bar', desc: 'Provincial revenue ranking' },
    { icon: '🏆', name: 'Top Subscribers (Leaderboard)', query: 'SELECT msisdn, region, recharge_amount FROM subscriber ORDER BY recharge_amount DESC LIMIT 10', type: 'SQL', viz: 'horizontal_bar', desc: 'VIP highest recharge accounts' },
    { icon: '📶', name: 'Traffic Mix (Stacked Bar)', query: 'SELECT region, SUM(data_mb) AS data_mb, SUM(voice_minutes) AS voice_minutes FROM usage GROUP BY region ORDER BY data_mb DESC', type: 'SQL', viz: 'stacked_bar', desc: 'Data vs Voice mix by region' },
    { icon: '🥧', name: 'Tariff Plan Share (Pie)', query: 'SELECT plan, COUNT(*) AS count FROM subscriber GROUP BY plan ORDER BY count DESC', type: 'SQL', viz: 'pie', desc: 'Market share breakdown' },
    { icon: '🍩', name: 'Subscription Composition (Donut)', query: 'Show subscriber plan share donut', type: 'NLP', viz: 'donut', desc: 'Donut chart with total aggregate' },
    { icon: '🌊', name: 'Throughput Growth (Area)', query: 'SELECT date, SUM(amount) AS amount FROM revenue GROUP BY date ORDER BY date', type: 'SQL', viz: 'area', desc: 'Cumulative throughput curve' },
    { icon: '📉', name: '4G vs 5G Trajectory (Stacked Area)', query: 'Show 4G vs 5G traffic trajectory stacked area', type: 'NLP', viz: 'stacked_area', desc: 'Multi-technology volume curve' },
    { icon: '⁖', name: 'Recharge vs Usage (Scatter)', query: 'SELECT msisdn, recharge_amount FROM subscriber ORDER BY recharge_amount DESC LIMIT 20', type: 'SQL', viz: 'scatter', desc: 'Correlation between recharge and consumption' },
    { icon: '🫧', name: '3D Node Analysis (Bubble)', query: 'Show 3D node bubble analysis', type: 'NLP', viz: 'bubble', desc: '3-metric bubble chart' },
    { icon: '🔥', name: 'Tower Traffic (Heatmap)', query: 'SELECT region, tower, SUM(data_mb) AS data_mb FROM usage GROUP BY region, tower ORDER BY data_mb DESC', type: 'SQL', viz: 'heatmap', desc: 'Cell tower congestion matrix' },
    { icon: '⏱', name: 'Core SLA Health (Gauge)', query: 'SELECT metric_value AS value FROM telecom_kpis WHERE category = \'SLA\' LIMIT 1', type: 'SQL', viz: 'gauge', desc: 'Radial SLA speedometer' },
    { icon: '🎯', name: 'Target SLA Benchmark (Bullet)', query: 'SELECT kpi_name, metric_value, target_value FROM telecom_kpis ORDER BY kpi_name', type: 'SQL', viz: 'bullet', desc: 'Qualitative performance bands' },
    { icon: '🕯', name: 'Bandwidth Volatility (Candlestick)', query: 'Show bandwidth volatility candlestick', type: 'NLP', viz: 'candlestick', desc: 'Peak network volatility (OHLC)' },
    { icon: '🌹', name: 'Tower Directional Load (Polar)', query: 'Show tower directional polar load', type: 'NLP', viz: 'polar', desc: 'Rose polar load distribution' },
    { icon: '🔀', name: 'Traffic Routing (Sankey)', query: 'Show network traffic routing sankey flow', type: 'NLP', viz: 'sankey', desc: 'Multi-hop network transition flow' },
    { icon: '⚡', name: 'Revenue Velocity (Sparkline)', query: 'Show weekly revenue velocity scorecard sparkline', type: 'NLP', viz: 'sparkline', desc: 'Trendline KPI scorecard' },
    { icon: '🕸', name: 'Capability Profile (Radar)', query: 'Show network operational capability radar', type: 'NLP', viz: 'radar', desc: 'Spider evaluation across SLA & Coverage' },
    { icon: '🗂', name: 'Market Share (Treemap)', query: 'SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region ORDER BY amount DESC', type: 'SQL', viz: 'treemap', desc: 'Nested rectangular market share' },
    { icon: '⏳', name: 'Customer Funnel (Funnel)', query: 'SELECT status, COUNT(*) AS count FROM subscriber GROUP BY status ORDER BY count DESC', type: 'SQL', viz: 'funnel', desc: 'Acquisition to retention pipeline' },
    { icon: '🪜', name: 'Revenue Walk (Waterfall)', query: 'SELECT category, SUM(amount) AS amount FROM revenue GROUP BY category ORDER BY amount DESC', type: 'SQL', viz: 'waterfall', desc: 'Financial variance bridge' },
    { icon: '🗺️', name: 'Geospatial Base Stations (Google Maps)', query: 'Display google map base stations', type: 'NLP', viz: 'google-map', desc: 'Interactive geographic map' },
    { icon: '🕸️', name: 'Fraud & Network Graph (Link Analysis)', query: 'Show link analysis caller network', type: 'NLP', viz: 'link-analysis', desc: 'Caller relationship and fraud rings' }
  ];

  @HostListener('window:keydown', ['$event'])
  handleKeyboardShortcuts(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.onSaveWorkspaceFromMenu();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (target && !target.closest('#workspace-menu-button') && !target.closest('#workspace-menu-dropdown')) {
      this.workspaceMenuOpen.set(false);
    }
    if (target && !target.closest('#sql-autocomplete-dropdown') && !target.closest('#sql-editor-textarea')) {
      this.showAutocomplete.set(false);
    }
  }

  suggestions = [
    'Show revenue trend for last 30 days',
    'Show top 10 subscribers by recharge amount',
    'Compare data usage by region',
    'Show inactive subscribers',
    'Display network usage on map',
    'Display google map base stations',
    'Show link analysis caller network'
  ];

  // 20+ Top BI Charts Catalog Definition for the Gallery
  topBiCharts = [
    { type: 'line', name: 'Line Trend Spline', category: 'trend', icon: '📈', desc: 'Continuous time-series revenue and data traffic trajectory with gradient fill.', sampleProps: { chartType: 'line', title: 'Daily Revenue Run-Rate', xAxis: 'date', yAxis: 'amount', data: this.generateSampleTrend() } },
    { type: 'bar', name: 'Vertical Column Bar', category: 'compare', icon: '📊', desc: 'Categorical distribution and regional capacity comparison.', sampleProps: { chartType: 'bar', title: 'Regional Revenue Comparison', xAxis: 'region', yAxis: 'amount', data: this.generateSampleRegions() } },
    { type: 'horizontal_bar', name: 'Horizontal Leaderboard', category: 'compare', icon: '🏆', desc: 'Top subscriber rankings, high-value recharges, and quota utilization.', sampleProps: { chartType: 'horizontal_bar', title: 'Top Regional Leaderboard', xAxis: 'region', yAxis: 'amount', data: this.generateSampleRegions() } },
    { type: 'stacked_bar', name: 'Stacked Multi-Metric Bar', category: 'compare', icon: '📶', desc: 'Data, Voice, and SMS breakdown per provincial node.', sampleProps: { chartType: 'stacked_bar', title: 'Traffic Mix by Province', xAxis: 'region', data: this.generateSampleUsage() } },
    { type: 'pie', name: 'Categorical Pie Chart', category: 'share', icon: '🥧', desc: 'Subscriber tariff plan distribution and market share.', sampleProps: { chartType: 'pie', title: 'Tariff Plan Share', labelKey: 'plan', valueKey: 'count', data: this.generateSamplePlans() } },
    { type: 'donut', name: 'Donut with Center KPI', category: 'share', icon: '🍩', desc: 'Composition analysis with aggregate total callout.', sampleProps: { chartType: 'donut', title: 'Subscription Composition', labelKey: 'plan', valueKey: 'count', data: this.generateSamplePlans() } },
    { type: 'area', name: 'Area Trend Stream', category: 'trend', icon: '🌊', desc: 'Cumulative volume under the curve for network capacity growth.', sampleProps: { chartType: 'area', title: 'Throughput Volume Growth', xAxis: 'date', yAxis: 'amount', data: this.generateSampleTrend() } },
    { type: 'stacked_area', name: 'Stacked Area Multi-Layer', category: 'trend', icon: '📉', desc: 'Multi-layer cumulative traffic contribution over time.', sampleProps: { chartType: 'stacked_area', title: '4G vs 5G Traffic Trajectory', data: this.generateSampleTrend() } },
    { type: 'scatter', name: '2D Correlation Scatter Plot', category: 'dist', icon: '⁖', desc: 'Identify correlation between recharge amount and data consumption.', sampleProps: { chartType: 'scatter', title: 'Recharge vs Usage Correlation', xAxis: 'recharge_amount', yAxis: 'amount', data: this.generateSampleScatter() } },
    { type: 'bubble', name: '3-Metric Bubble Chart', category: 'dist', icon: '🫧', desc: 'Visualize 3 dimensions simultaneously (X: Volume, Y: Cost, Bubble Size: MSISDNs).', sampleProps: { chartType: 'bubble', title: '3D Node Multi-Variable Analysis', data: this.generateSampleRegions() } },
    { type: 'heatmap', name: '2D Intensity Matrix Heatmap', category: 'dist', icon: '🔥', desc: 'Network congestion matrix by hour-of-day and cell tower.', sampleProps: { chartType: 'heatmap', title: 'Tower Traffic Heatmap', data: this.generateSampleUsage() } },
    { type: 'gauge', name: 'Radial SLA Speedometer', category: 'kpi', icon: '⏱', desc: 'Real-time performance KPI target index and uptime percentage.', sampleProps: { chartType: 'gauge', title: 'Core SLA Health Target', valueKey: 'value', data: [{ value: 94.6 }] } },
    { type: 'radar', name: 'Radar / Spider Chart', category: 'compare', icon: '🕸', desc: 'Multi-axial assessment across Coverage, Throughput, Latency, and SLA.', sampleProps: { chartType: 'radar', title: 'Network Operational Radar Profile', data: [] } },
    { type: 'treemap', name: 'Treemap Market Composition', category: 'share', icon: '🗂', desc: 'Hierarchical nested rectangles scaled by subscriber revenue.', sampleProps: { chartType: 'treemap', title: 'Revenue Share Treemap', data: this.generateSampleRegions() } },
    { type: 'funnel', name: 'Conversion Funnel', category: 'flow', icon: '⏳', desc: 'Onboarding pipeline and subscriber retention drop-off.', sampleProps: { chartType: 'funnel', title: 'Customer Acquisition Funnel', data: [] } },
    { type: 'waterfall', name: 'Financial Variance Waterfall', category: 'flow', icon: '🪜', desc: 'Bridge between starting revenue, positive gains, and negative churn.', sampleProps: { chartType: 'waterfall', title: 'Revenue Walk & Variance Walk', data: [] } },
    { type: 'boxplot', name: 'Box & Whisker Quartile Plot', category: 'dist', icon: '📦', desc: 'Quartile distribution, median latency, and regional outliers.', sampleProps: { chartType: 'boxplot', title: 'Data Speed Distribution', data: [] } },
    { type: 'bullet', name: 'Performance Bullet Benchmark', category: 'kpi', icon: '🎯', desc: 'Actual vs Target against qualitative poor/satisfactory/good bands.', sampleProps: { chartType: 'bullet', title: 'Throughput Target Bullet Index', data: [] } },
    { type: 'candlestick', name: 'Candlestick (OHLC) Volatility', category: 'dist', icon: '🕯', desc: 'Peak usage volatility showing Open, High, Low, and Close points.', sampleProps: { chartType: 'candlestick', title: 'Hourly Bandwidth Volatility', data: [] } },
    { type: 'polar', name: 'Polar / Coxcomb Rose Chart', category: 'share', icon: '🌹', desc: 'Cyclical usage patterns with radius proportional to volume.', sampleProps: { chartType: 'polar', title: 'Tower Directional Polar Load', data: [] } },
    { type: 'sankey', name: 'Sankey Multi-Hop Flow', category: 'flow', icon: '🔀', desc: 'Traffic flow routes transitioning from access towers to corporate cloud.', sampleProps: { chartType: 'sankey', title: 'Network Routing Sankey Flow', data: [] } },
    { type: 'sparkline', name: 'Scorecard with Mini Sparkline', category: 'kpi', icon: '⚡', desc: 'High-impact metric card with 7-day trend sparkline.', sampleProps: { chartType: 'sparkline', title: 'Weekly Revenue Velocity', data: [] } },
    { type: 'chord', name: 'Chord Dependency Matrix', category: 'flow', icon: '⭕', desc: 'Bilateral communication volume exchanged between provincial hubs.', sampleProps: { chartType: 'chord', title: 'Provincial Interconnect Chord', data: [] } }
  ];

  filteredGalleryCharts = computed(() => {
    const cat = this.galleryCategory();
    if (cat === 'all') return this.topBiCharts;
    return this.topBiCharts.filter(c => c.category === cat);
  });

  ngOnInit() {
    this.actionService.pageUpdates$.subscribe((newPage) => {
      try {
        const validated = this.validator.validateResponse(newPage);
        this.dashboardService.activePage.set(validated);
      } catch (err: any) {
        console.error('Drill down schema mismatch:', err);
        this.dashboardService.error.set(`Schema Error: ${err.message}`);
      }
    });

    if (this.dashboardService.token()) {
      this.loadCustomerEnvironment();
    }
  }

  ngOnDestroy() {
    this.stopWidgetResize();
  }

  executeCertifiedMetric(metricId: string, dimension?: string): void {
    this.dashboardService.loading.set(true);
    this.semanticService.executeMetric(metricId, dimension).subscribe({
      next: (res) => {
        this.dashboardService.loading.set(false);
        if (res) {
          this.dashboardService.activePage.set(res);
          this.activeStudioTab.set('canvas');
          this.lastQueryResponse.set(res);
        }
      },
      error: (err) => {
        this.dashboardService.loading.set(false);
        this.dashboardService.error.set(`Semantic Query Error: ${err.message || 'Execution failed'}`);
      }
    });
  }

  selectMetricForCopilot(metric: MetricDefinition, dimension = 'region'): void {
    this.queryText.set(`Show ${metric.displayName} by ${dimension}`);
    this.activeStudioTab.set('ai_copilot');
    this.aiInputMode.set('natural');
    this.onSubmitQuery();
  }

  triggerAnomalyScan(): void {
    this.autonomousService.triggerScan().subscribe({
      next: (anoms) => {
        this.showToast('info', `Autonomous scan completed: ${anoms.length} anomalies analyzed.`);
      },
      error: (err) => {
        this.showToast('error', `Scan failed: ${err.message || 'Error'}`);
      }
    });
  }

  selectAnomaly(anomaly: TelcoAnomaly): void {
    this.autonomousService.selectedAnomaly.set(anomaly);
  }

  executeAutonomousAction(anomaly: TelcoAnomaly, action: TelcoActionOption): void {
    this.autonomousService.executeAction(
      anomaly.id,
      action.actionType,
      action.label,
      action.payload
    ).subscribe({
      next: (rec) => {
        this.showToast('success', `Action executed: ${rec.actionLabel} (${rec.executionId})`);
      },
      error: (err) => {
        this.showToast('error', `Action execution failed: ${err.message || 'Error'}`);
      }
    });
  }

  getComponentType(type: string) {
    return this.registry.getComponentType(type);
  }

  setStudioTab(tab: StudioTab) {
    this.activeStudioTab.set(tab);
  }

  togglePresentationMode() {
    this.presentationMode.update(v => !v);
  }

  toggleSidebar() {
    this.sidebarOpen.update(v => !v);
  }

  onLogin(): void {
    const user = this.username().trim();
    this.dashboardService.login(user, this.password()).subscribe({
      next: () => {
        this.loadCustomerEnvironment();
        this.showToast('success', `Signed in as ${user} (${this.dashboardService.organizationName()})`);
      },
      error: (err) => {
        this.showToast('error', err.error?.error || 'Authentication failed. Please verify credentials.');
      }
    });
  }

  onRegister(): void {
    const u = this.registerUsername().trim();
    const p = this.registerPassword().trim();
    const org = this.registerOrgName().trim();
    if (!u || !p) {
      this.showToast('error', 'Username and password are required.');
      return;
    }
    this.dashboardService.register(u, p, org, this.registerEmail()).subscribe({
      next: (res) => {
        this.showToast('success', `Welcome ${u}! Workspace created for ${res.organizationName || org}.`);
        this.loadCustomerEnvironment();
      },
      error: (err) => {
        this.showToast('error', err.error?.error || 'Registration failed.');
      }
    });
  }

  loadCustomerEnvironment(): void {
    this.dashboardService.loadDashboards();
    this.loadDatasets();
    this.queryService.loadQueries();
    this.viewService.loadViews();
    this.dashboardService.restoreActiveWorkspace();
    this.semanticService.fetchMetrics().subscribe();
    this.semanticService.fetchDimensions().subscribe();
    this.autonomousService.fetchAnomalies().subscribe();
    this.autonomousService.fetchActionHistory().subscribe();
    this.datasourceService.fetchDataSources().subscribe();
  }

  openDatabaseModal(): void {
    this.showDatabaseModal.set(true);
    this.dbTestStatus.set(null);
    this.datasourceService.fetchDataSources().subscribe();
  }

  closeDatabaseModal(): void {
    this.showDatabaseModal.set(false);
  }

  onDbFormEngineChange(engineRaw: string): void {
    const engine = engineRaw as EngineType;
    this.dbFormType.set(engine);
    const dialect = ENGINE_DIALECTS[engine];
    if (dialect?.defaultPort) {
      this.dbFormPort.set(dialect.defaultPort);
    }
    if (engine === 'ELASTICSEARCH') {
      this.dbFormDatabase.set('default');
    } else if (engine === 'MONGODB' && this.dbFormDatabase() === 'telecom_dw') {
      this.dbFormDatabase.set('admin');
    }
  }

  testDbConnection(): void {
    this.isTestingDb.set(true);
    this.dbTestStatus.set(null);
    const cfg: Partial<DataSourceConfig> = {
      name: this.dbFormName(),
      dbType: this.dbFormType(),
      host: this.dbFormHost(),
      port: this.dbFormPort(),
      databaseName: this.dbFormDatabase(),
      username: this.dbFormUsername(),
      password: this.dbFormPassword(),
      jdbcUrl: this.dbFormJdbcUrl()
    };
    this.datasourceService.testConnection(cfg).subscribe({
      next: (res) => {
        this.isTestingDb.set(false);
        this.dbTestStatus.set(res);
        if (res.success) {
          this.showToast('success', res.message);
        } else {
          this.showToast('error', res.message);
        }
      },
      error: (err) => {
        this.isTestingDb.set(false);
        const res = { success: false, message: err.error?.message || 'Connection test failed' };
        this.dbTestStatus.set(res);
        this.showToast('error', res.message);
      }
    });
  }

  saveDbConnection(): void {
    const cfg: Partial<DataSourceConfig> = {
      name: this.dbFormName(),
      dbType: this.dbFormType(),
      host: this.dbFormHost(),
      port: this.dbFormPort(),
      databaseName: this.dbFormDatabase(),
      username: this.dbFormUsername(),
      password: this.dbFormPassword(),
      jdbcUrl: this.dbFormJdbcUrl()
    };
    this.datasourceService.saveDataSource(cfg).subscribe({
      next: (saved) => {
        this.showToast('success', `Database "${saved.name}" connected and saved!`);
        this.dbTestStatus.set(null);
      },
      error: (err) => {
        this.showToast('error', err.error?.error || 'Failed to save database connection.');
      }
    });
  }

  deleteDbConnection(id: number): void {
    this.datasourceService.deleteDataSource(id).subscribe({
      next: () => this.showToast('info', 'Database connection removed.'),
      error: () => this.showToast('error', 'Failed to remove connection.')
    });
  }

  selectDataSourceForInspect(ds: DataSourceConfig): void {
    this.datasourceService.activeDataSource.set(ds);
    if (ds.id) {
      this.datasourceService.fetchTables(ds.id).subscribe();
    }
  }

  syncTableToWorkspace(tableName: string): void {
    const activeDs = this.datasourceService.activeDataSource();
    if (!activeDs?.id) return;
    this.isSyncingTable.set(tableName);
    this.datasourceService.syncTableToOlap(activeDs.id, tableName).subscribe({
      next: (res) => {
        this.isSyncingTable.set(null);
        this.showToast('success', res.message || `Table "${tableName}" synced to workspace OLAP engine!`);
        this.loadDatasets();
      },
      error: (err) => {
        this.isSyncingTable.set(null);
        this.showToast('error', err.error?.error || 'Failed to sync table to workspace.');
      }
    });
  }

  onLogout() {
    this.dashboardService.logout();
    this.datasourceService.reset();
    this.viewService.reset();
    this.datasets.set([]);
    this.activePreviewDataset.set(null);
    this.lastQueryResponse.set(null);
  }

  // AI & Query Execution
  setInputMode(mode: 'natural' | 'sql') {
    this.aiInputMode.set(mode);
    this.showAutocomplete.set(false);
  }

  onSubmitQuery() {
    const query = this.aiInputMode() === 'sql' ? this.sqlEditorValue().trim() : this.queryText().trim();
    if (!query) return;
    this.runQuery(query);
  }

  toggleSqlView() {
    this.showSql.update(v => !v);
  }

  runPreset(preset: { query: string; viz?: string }) {
    if (preset.viz) {
      this.desiredVisualization.set(preset.viz);
    }
    this.runQuery(preset.query, preset.viz);
  }

  runQuery(text: string, vizOverride?: string) {
    if (!text || !text.trim()) return;
    const isSql = text.trim().toLowerCase().startsWith('select') || text.trim().toLowerCase().startsWith('with');
    if (isSql) {
      this.sqlEditorValue.set(text);
      this.aiInputMode.set('sql');
    } else {
      this.queryText.set(text);
      this.aiInputMode.set('natural');
    }

    const desiredViz = vizOverride ?? this.desiredVisualization();

    this.showSql.set(false);
    this.dashboardService.localFilters.set({});
    this.dashboardService.loading.set(true);
    this.dashboardService.error.set(null);

    this.aiService.postQuery(text, desiredViz).subscribe({
      next: (response) => {
        try {
          const validated = this.validator.validateResponse(response);
          this.lastQueryResponse.set(validated);
          this.dashboardService.loading.set(false);
        } catch (e: any) {
          console.error('Validation failure:', e);
          this.dashboardService.error.set(`Schema Error: ${e.message}`);
          this.dashboardService.loading.set(false);
        }
      },
      error: (err) => {
        console.error('API query failure:', err);
        this.dashboardService.error.set(err.error?.error || 'Connection to analytics engine failed.');
        this.dashboardService.loading.set(false);
      }
    });
  }

  // ==========================================================
  // INTERACTIVE CHART & TABLE SWITCHER & CUSTOMIZER
  // ==========================================================
  openWidgetCustomizer(comp: A2UIComponent, source: 'canvas' | 'copilot') {
    this.customizingComponent.set({ comp, source });
  }

  closeWidgetCustomizer() {
    this.customizingComponent.set(null);
  }

  applyWidgetCustomization(updated: A2UIComponent) {
    const ctx = this.customizingComponent();
    if (!ctx) return;

    if (ctx.source === 'canvas') {
      this.replaceComponentInActivePage(ctx.comp.id, updated, true);
    } else {
      const last = this.lastQueryResponse();
      if (last) {
        this.lastQueryResponse.set({
          ...last,
          page: {
            ...last.page,
            components: last.page.components.map(c => c.id === ctx.comp.id ? updated : c)
          }
        });
      }
    }
    this.customizingComponent.set(null);
    this.showToast('success', 'Customization applied!');
  }

  pinCustomizedWidgetToCanvas(updated: A2UIComponent) {
    const cloned: A2UIComponent = {
      ...JSON.parse(JSON.stringify(updated)),
      id: `custom_widget_${Date.now()}`
    };
    this.appendComponentToWorkspace(cloned);
    this.customizingComponent.set(null);
    this.activeStudioTab.set('canvas');
    this.showToast('success', `Pinned "${cloned.props?.title || 'Widget'}" to Canvas!`);
  }

  pinCustomWidgetFromDataHub(comp: A2UIComponent) {
    this.appendComponentToWorkspace(comp);
    this.activeStudioTab.set('canvas');
    this.showToast('success', `Pinned "${comp.props?.title || 'DataHub Visual'}" to Canvas!`);
  }

  quickSwitchComponentType(
    comp: A2UIComponent,
    targetType: 'chart' | 'table' | 'kpi' | 'map',
    chartType?: string,
    source: 'canvas' | 'copilot' = 'copilot'
  ) {
    const nextProps: Record<string, any> = { ...(comp.props || {}) };
    const data: any[] = Array.isArray(nextProps['data']) ? nextProps['data'] : [];
    const allCols: string[] = Array.isArray(nextProps['allColumns']) && nextProps['allColumns'].length > 0
      ? nextProps['allColumns']
      : (data.length > 0 ? Object.keys(data[0]).filter(k => k !== 'tenant_id') : []);
    const numCols = data.length > 0 ? allCols.filter(k => typeof data[0][k] === 'number') : [];
    const catCols = allCols.filter(k => !numCols.includes(k) && k !== 'id');

    const defaultX = nextProps['xAxis'] || nextProps['labelKey'] || catCols[0] || allCols[0] || '';
    const defaultY = nextProps['yAxis'] || nextProps['valueKey'] || numCols[0] || allCols.find(c => c !== defaultX) || allCols[0] || '';

    if (targetType === 'chart') {
      nextProps['chartType'] = chartType || nextProps['chartType'] || 'bar';
      if (!nextProps['xAxis'] && defaultX) nextProps['xAxis'] = defaultX;
      if (!nextProps['labelKey'] && defaultX) nextProps['labelKey'] = defaultX;
      if (!nextProps['yAxis'] && defaultY) nextProps['yAxis'] = defaultY;
      if (!nextProps['valueKey'] && defaultY) nextProps['valueKey'] = defaultY;
      if (!nextProps['seriesKeys'] && numCols.length > 0) nextProps['seriesKeys'] = numCols.slice(0, 4);
    } else if (targetType === 'table') {
      if (!Array.isArray(nextProps['columns']) || nextProps['columns'].length === 0) {
        nextProps['columns'] = allCols;
      }
    } else if (targetType === 'kpi') {
      if (!nextProps['valueKey'] && defaultY) nextProps['valueKey'] = defaultY;
      if (!nextProps['metric'] && defaultY) nextProps['metric'] = defaultY;
    } else if (targetType === 'map') {
      if (!nextProps['regionKey'] && defaultX) nextProps['regionKey'] = defaultX;
      if (!nextProps['valueKey'] && defaultY) nextProps['valueKey'] = defaultY;
    }

    nextProps['allColumns'] = allCols;

    const updated: A2UIComponent = { ...comp, type: targetType, props: nextProps };
    if (source === 'canvas') {
      this.replaceComponentInActivePage(comp.id, updated, true);
    } else {
      const last = this.lastQueryResponse();
      if (last) {
        this.lastQueryResponse.set({
          ...last,
          page: {
            ...last.page,
            components: last.page.components.map(c => c.id === comp.id ? updated : c)
          }
        });
      }
    }
  }

  addCompanionView(comp: A2UIComponent) {
    const lastRes = this.lastQueryResponse();
    if (!lastRes) return;

    const targetType = comp.type === 'table' ? 'chart' : 'table';
    const nextProps: Record<string, any> = { ...(comp.props || {}) };
    const data: any[] = Array.isArray(nextProps['data']) ? nextProps['data'] : [];
    const allCols: string[] = Array.isArray(nextProps['allColumns']) && nextProps['allColumns'].length > 0
      ? nextProps['allColumns']
      : (data.length > 0 ? Object.keys(data[0]).filter(k => k !== 'tenant_id') : []);
    const numCols = data.length > 0 ? allCols.filter(k => typeof data[0][k] === 'number') : [];
    const catCols = allCols.filter(k => !numCols.includes(k) && k !== 'id');

    if (targetType === 'table') {
      nextProps['columns'] = allCols;
      nextProps['title'] = `${nextProps['title'] || 'Query'} — Data Table`;
    } else {
      nextProps['chartType'] = 'bar';
      nextProps['xAxis'] = catCols[0] || allCols[0] || '';
      nextProps['yAxis'] = numCols[0] || allCols[1] || allCols[0] || '';
      nextProps['labelKey'] = nextProps['xAxis'];
      nextProps['valueKey'] = nextProps['yAxis'];
      nextProps['title'] = `${nextProps['title'] || 'Query'} — Chart`;
    }

    const companion: A2UIComponent = {
      id: `companion_${targetType}_${Date.now()}`,
      type: targetType,
      props: nextProps
    };

    const nextComps = [...lastRes.page.components, companion];
    const updatedPage: A2UIResponse = {
      ...lastRes,
      page: { ...lastRes.page, components: nextComps }
    };
    this.lastQueryResponse.set(updatedPage);
    this.showToast('success', targetType === 'table' ? 'Added companion Data Table!' : 'Added companion Chart!');
  }

  private replaceComponentInActivePage(compId: string, updated: A2UIComponent, markUnsaved: boolean) {
    const activePage = this.dashboardService.activePage();
    if (!activePage) return;
    this.dashboardService.activePage.set({
      ...activePage,
      page: {
        ...activePage.page,
        components: activePage.page.components.map(c => c.id === compId ? updated : c)
      }
    });
    if (markUnsaved) {
      this.hasUnsavedChanges.set(true);
    }
  }

  // ==========================================================
  // SQL KEYWORD & SCHEMA AUTOCOMPLETE ENGINE (IDE CAPABILITY)
  // ==========================================================
  onSqlInputChange(val: string, textarea?: HTMLTextAreaElement) {
    this.sqlEditorValue.set(val);
    if (!textarea) return;

    const cursorPos = textarea.selectionStart;
    const textBefore = val.slice(0, cursorPos);
    const match = textBefore.match(/([a-zA-Z0-9_\.]+)$/);

    if (!match) {
      this.showAutocomplete.set(false);
      return;
    }

    const token = match[1];
    this.currentWordPrefix = token;
    this.wordStartIndex = cursorPos - token.length;

    const suggestions: SqlSuggestion[] = [];
    const tokenLower = token.toLowerCase();

    // 1. Match SQL Keywords
    for (const kw of this.sqlKeywords) {
      if (kw.toLowerCase().startsWith(tokenLower)) {
        suggestions.push({ label: kw, kind: 'keyword', detail: 'SQL Keyword' });
      }
    }

    // 2. Match Tables
    for (const t of this.standardTables) {
      if (t.name.toLowerCase().startsWith(tokenLower)) {
        suggestions.push({ label: t.name, kind: 'table', detail: t.desc });
      }
    }
    for (const ds of this.datasets()) {
      if (ds.tableName.toLowerCase().startsWith(tokenLower)) {
        suggestions.push({ label: ds.tableName, kind: 'table', detail: `Custom Dataset (${ds.rowCount} rows)` });
      }
    }

    // 3. Match Columns
    for (const [tbl, cols] of Object.entries(this.tableColumns)) {
      for (const col of cols) {
        if (col.toLowerCase().startsWith(tokenLower) && !suggestions.some(s => s.label === col)) {
          suggestions.push({ label: col, kind: 'column', detail: `Column in ${tbl}` });
        }
      }
    }

    if (suggestions.length > 0) {
      this.sqlSuggestions.set(suggestions.slice(0, 10));
      this.activeSuggestionIndex.set(0);
      this.showAutocomplete.set(true);
    } else {
      this.showAutocomplete.set(false);
    }
  }

  onSqlKeyDown(event: KeyboardEvent, textarea?: HTMLTextAreaElement) {
    if (!this.showAutocomplete()) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (this.activeSuggestionIndex() + 1) % this.sqlSuggestions().length;
      this.activeSuggestionIndex.set(next);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = (this.activeSuggestionIndex() - 1 + this.sqlSuggestions().length) % this.sqlSuggestions().length;
      this.activeSuggestionIndex.set(prev);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const selected = this.sqlSuggestions()[this.activeSuggestionIndex()];
      if (selected) {
        this.selectSuggestion(selected, textarea);
      }
    } else if (event.key === 'Escape') {
      this.showAutocomplete.set(false);
    }
  }

  selectSuggestion(suggestion: SqlSuggestion, textarea?: HTMLTextAreaElement) {
    const val = this.sqlEditorValue();
    const before = val.slice(0, this.wordStartIndex);
    const after = val.slice(this.wordStartIndex + this.currentWordPrefix.length);
    const newText = before + suggestion.label + (suggestion.kind === 'keyword' ? ' ' : '') + after;

    this.sqlEditorValue.set(newText);
    this.showAutocomplete.set(false);

    if (textarea) {
      setTimeout(() => {
        textarea.focus();
        const newPos = before.length + suggestion.label.length + (suggestion.kind === 'keyword' ? 1 : 0);
        textarea.setSelectionRange(newPos, newPos);
      });
    }
  }

  insertKeyword(keyword: string) {
    const current = this.sqlEditorValue().trim();
    this.sqlEditorValue.set(`${current} ${keyword} `);
    if (this.sqlTextareaRef?.nativeElement) {
      this.sqlTextareaRef.nativeElement.focus();
    }
  }

  formatSql() {
    let sql = this.sqlEditorValue().trim();
    const keywords = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'LEFT JOIN', 'INNER JOIN', 'JOIN'];
    keywords.forEach(kw => {
      const reg = new RegExp(`\\b${kw}\\b`, 'gi');
      sql = sql.replace(reg, `\n${kw}`);
    });
    this.sqlEditorValue.set(sql.trim());
  }

  // ==========================================================
  // SAVED QUERIES MANAGEMENT (CRUD & 1-CLICK EXECUTION)
  // ==========================================================
  toggleSavedQueriesDrawer() {
    this.savedQueriesDrawerOpen.update(v => !v);
  }

  openSaveQueryModal(presetQuery?: string) {
    if (presetQuery) {
      this.sqlEditorValue.set(presetQuery);
      this.aiInputMode.set('sql');
    }
    const query = this.aiInputMode() === 'sql' ? this.sqlEditorValue().trim() : this.queryText().trim();
    if (!query) {
      this.showToast('info', 'Please write a query before saving.');
      return;
    }
    const defaultTitle = this.aiInputMode() === 'sql' ? 'Telecom SQL Analysis' : this.queryText().slice(0, 40);
    this.saveQueryTitle.set(defaultTitle);
    this.saveQueryDesc.set('');
    this.saveQueryCategory.set('Financial');
    this.showSaveQueryModal.set(true);
  }

  closeSaveQueryModal() {
    this.showSaveQueryModal.set(false);
  }

  confirmSaveQuery() {
    const title = this.saveQueryTitle().trim();
    if (!title) return;

    const queryText = this.aiInputMode() === 'sql' ? this.sqlEditorValue().trim() : this.queryText().trim();
    const queryType = this.aiInputMode() === 'sql' ? 'SQL' : 'NATURAL_LANGUAGE';

    this.queryService.saveQuery({
      title,
      queryText,
      queryType,
      description: this.saveQueryDesc(),
      category: this.saveQueryCategory(),
      chartType: 'chart'
    }).subscribe({
      next: () => {
        this.showToast('success', `Query "${title}" saved successfully!`);
        this.closeSaveQueryModal();
      },
      error: (err) => {
        console.error('Failed to save query:', err);
        this.showToast('error', 'Failed to save query.');
      }
    });
  }

  runSavedQuery(q: SavedQuery) {
    if (q.queryType === 'SQL') {
      this.sqlEditorValue.set(q.queryText);
      this.aiInputMode.set('sql');
    } else {
      this.queryText.set(q.queryText);
      this.aiInputMode.set('natural');
    }
    this.runQuery(q.queryText);
    this.showToast('info', `Running saved query: "${q.title}"`);
    this.savedQueriesDrawerOpen.set(false);
  }

  deleteSavedQuery(q: SavedQuery, event: MouseEvent) {
    event.stopPropagation();
    if (!q.id) return;
    if (!confirm(`Delete saved query "${q.title}"?`)) return;

    this.queryService.deleteQuery(q.id).subscribe({
      next: () => {
        this.showToast('info', `Query "${q.title}" deleted.`);
      }
    });
  }

  // ==========================================================
  // SAVE GENERATED CHART TO DASHBOARD / WORKSPACE
  // ==========================================================
  openSaveChartModal(comp: A2UIComponent) {
    this.chartToSave.set(comp);
    this.chartCustomTitle.set(comp.props?.title || 'Analytics Metric');
    this.chartTargetColSpan.set(comp.props?.colSpan || 6);
    this.chartTargetHeight.set(comp.props?.widgetHeight || 340);
    this.chartTargetDashboardId.set('active');
    this.showSaveChartModal.set(true);
  }

  closeSaveChartModal() {
    this.showSaveChartModal.set(false);
    this.chartToSave.set(null);
  }

  setChartTargetDashboardId(rawValue: string) {
    if (rawValue === 'active') {
      this.chartTargetDashboardId.set('active');
    } else {
      const parsed = Number(rawValue);
      this.chartTargetDashboardId.set(Number.isFinite(parsed) ? parsed : 'active');
    }
  }

  private getCanvasComponentsForDashboard(db: DashboardConfig): A2UIComponent[] {
    const activeDb = this.dashboardService.activeDashboard();
    const activePage = this.dashboardService.activePage();
    if (activeDb && activeDb.id === db.id && activePage?.page?.components && activePage !== this.lastQueryResponse()) {
      return [...activePage.page.components];
    }
    return this.dashboardService.parseLayoutComponents(db.layoutConfig);
  }

  confirmSaveChartToDashboard() {
    const comp = this.chartToSave();
    if (!comp) return;

    const updatedComp: A2UIComponent = {
      ...JSON.parse(JSON.stringify(comp)),
      id: `saved_widget_${Date.now()}`,
      props: {
        ...comp.props,
        title: this.chartCustomTitle() || comp.props?.title,
        colSpan: this.chartTargetColSpan(),
        widgetHeight: this.chartTargetHeight()
      }
    };

    const targetId = this.chartTargetDashboardId();
    const targetDb = targetId === 'active'
      ? this.dashboardService.activeDashboard()
      : this.dashboardService.dashboards().find(d => String(d.id) === String(targetId));

    if (targetDb && targetDb.id) {
      const comps = [...this.getCanvasComponentsForDashboard(targetDb), updatedComp];
      this.isSaving.set(true);
      this.dashboardService.saveWorkspace(targetDb.name, JSON.stringify(comps), targetDb.id).subscribe({
        next: (savedDb) => {
          this.isSaving.set(false);
          this.showToast('success', `Chart saved to dashboard "${savedDb.name}"!`);
          this.closeSaveChartModal();
          this.selectDashboard(savedDb);
          this.setStudioTab('canvas');
        },
        error: (err) => {
          this.isSaving.set(false);
          console.error('Failed to save chart to dashboard:', err);
          this.showToast('error', err.error?.error || 'Failed to save chart to target dashboard.');
        }
      });
    } else {
      const existingComps = this.dashboardService.activePage()?.page?.components
        ? [...this.dashboardService.activePage()!.page.components]
        : [];
      const comps = [...existingComps, updatedComp];
      const workspaceName = targetDb?.name || this.chartCustomTitle() || 'My Analytics Workspace';
      this.isSaving.set(true);
      this.dashboardService.saveWorkspace(workspaceName, JSON.stringify(comps)).subscribe({
        next: (savedDb) => {
          this.isSaving.set(false);
          this.showToast('success', `Chart saved to dashboard "${savedDb.name}"!`);
          this.closeSaveChartModal();
          this.selectDashboard(savedDb);
          this.setStudioTab('canvas');
        },
        error: (err) => {
          this.isSaving.set(false);
          console.error('Failed to save chart to dashboard:', err);
          this.showToast('error', err.error?.error || 'Failed to save chart to target dashboard.');
        }
      });
    }
  }

  saveAsStandaloneKpi(comp: A2UIComponent) {
    const kpiComp: A2UIComponent = {
      id: `kpi_${Date.now()}`,
      type: 'kpi',
      props: {
        title: comp.props?.title || 'Key KPI Indicator',
        value: comp.props?.data?.[0]?.amount || comp.props?.data?.[0]?.value || 99.8,
        metric: comp.props?.title || 'SLA Target',
        colSpan: 4,
        widgetHeight: 260
      }
    };
    this.appendComponentToWorkspace(kpiComp);
    this.showToast('success', 'Saved as standalone KPI card in active workspace!');
    this.setStudioTab('canvas');
  }

  // ==========================================================
  // ANALYTICS VIEWS & DRAFTS (SAVE FOR FUTURE OR DRAFT + QUERIES)
  // ==========================================================
  openCreateViewModal(): void {
    this.editingViewId.set(null);
    this.viewFormName.set('');
    this.viewFormDesc.set('');
    this.viewFormQueryText.set(this.aiInputMode() === 'sql' ? this.sqlEditorValue() : (this.queryText() || 'SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region ORDER BY amount DESC;'));
    this.viewFormQueryType.set(this.aiInputMode() === 'sql' ? 'SQL' : 'NATURAL_LANGUAGE');
    this.viewFormSourceType.set('AI_COPILOT');
    this.viewFormConnectionId.set(null);
    this.viewFormConnectionName.set('');
    this.viewFormDatabaseName.set('');
    this.viewFormEngineType.set('');
    this.viewFormChartType.set('bar');
    this.viewFormWidgetConfig.set('');
    this.showViewModal.set(true);
  }

  openSaveCopilotViewModal(comp: A2UIComponent): void {
    const metaSql = this.lastQueryResponse()?.metadata?.['sql'];
    const editorQuery = this.aiInputMode() === 'sql' ? this.sqlEditorValue().trim() : this.queryText().trim();
    const queryText = (typeof metaSql === 'string' && metaSql.trim()) ? metaSql.trim() : editorQuery;
    const compCopy = JSON.parse(JSON.stringify(comp));
    if (compCopy.props?.data) {
      compCopy.props.data = compCopy.props.data.slice(0, 50);
    }

    this.editingViewId.set(null);
    this.viewFormName.set(comp.props?.title || 'AI Analytics View');
    this.viewFormDesc.set('');
    this.viewFormQueryText.set(queryText || 'SELECT region, SUM(amount) AS amount FROM revenue GROUP BY region;');
    this.viewFormQueryType.set((typeof metaSql === 'string' && metaSql.trim()) || this.aiInputMode() === 'sql' ? 'SQL' : 'NATURAL_LANGUAGE');
    this.viewFormSourceType.set('AI_COPILOT');
    this.viewFormConnectionId.set(null);
    this.viewFormConnectionName.set('');
    this.viewFormDatabaseName.set('');
    this.viewFormEngineType.set('');
    this.viewFormChartType.set(comp.type === 'chart' ? (comp.props?.chartType || 'bar') : comp.type);
    this.viewFormWidgetConfig.set(JSON.stringify(compCopy));
    this.showViewModal.set(true);
  }

  openSaveDataHubViewModal(payload: {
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
  }): void {
    this.editingViewId.set(null);
    this.viewFormName.set(payload.name || 'DataHub Query View');
    this.viewFormDesc.set('');
    this.viewFormQueryText.set(payload.queryText || '');
    this.viewFormQueryType.set(payload.queryType || 'SQL');
    this.viewFormSourceType.set('DATAHUB');
    this.viewFormConnectionId.set(payload.connectionId ?? null);
    this.viewFormConnectionName.set(payload.connectionName || '');
    this.viewFormDatabaseName.set(payload.databaseName || '');
    this.viewFormEngineType.set(payload.engineType || '');
    this.viewFormChartType.set(payload.chartType || 'table');
    this.viewFormWidgetConfig.set(payload.widgetConfig || '');
    this.showViewModal.set(true);
  }

  openEditViewModal(view: AnalyticsView): void {
    this.editingViewId.set(view.id ?? null);
    this.viewFormName.set(view.name);
    this.viewFormDesc.set(view.description || '');
    this.viewFormQueryText.set(view.queryText);
    this.viewFormQueryType.set(view.queryType || 'SQL');
    this.viewFormSourceType.set((view.sourceType as any) || 'AI_COPILOT');
    this.viewFormConnectionId.set(view.connectionId ?? null);
    this.viewFormConnectionName.set(view.connectionName || '');
    this.viewFormDatabaseName.set(view.databaseName || '');
    this.viewFormEngineType.set(view.engineType || '');
    this.viewFormChartType.set(view.chartType || 'bar');
    this.viewFormWidgetConfig.set(view.widgetConfig || '');
    this.showViewModal.set(true);
  }

  closeViewModal(): void {
    this.showViewModal.set(false);
    this.editingViewId.set(null);
  }

  saveViewModal(status: ViewStatus): void {
    const name = this.viewFormName().trim();
    const queryText = this.viewFormQueryText().trim();
    if (!name || !queryText) {
      this.showToast('error', 'View name and query text are required.');
      return;
    }

    const payload: Partial<AnalyticsView> = {
      name,
      description: this.viewFormDesc().trim(),
      queryText,
      queryType: this.viewFormQueryType(),
      sourceType: this.viewFormSourceType(),
      connectionId: this.viewFormConnectionId(),
      connectionName: this.viewFormConnectionName() || undefined,
      databaseName: this.viewFormDatabaseName() || undefined,
      engineType: this.viewFormEngineType() || undefined,
      chartType: this.viewFormChartType(),
      widgetConfig: this.viewFormWidgetConfig() || undefined,
      status
    };

    const editId = this.editingViewId();
    this.isSavingView.set(true);
    const obs = editId
      ? this.viewService.updateView(editId, payload)
      : this.viewService.createView(payload);

    obs.subscribe({
      next: (saved) => {
        this.isSavingView.set(false);
        this.closeViewModal();
        const label = saved.status === 'DRAFT' ? 'saved as Draft' : 'saved for future use';
        this.showToast('success', `View "${saved.name}" ${label}!`);
      },
      error: (err) => {
        this.isSavingView.set(false);
        this.showToast('error', err.error?.error || 'Failed to save view.');
      }
    });
  }

  publishDraftView(view: AnalyticsView): void {
    if (!view.id) return;
    this.viewService.publishView(view.id).subscribe({
      next: (saved) => {
        this.showToast('success', `Draft "${saved.name}" published to Saved Views!`);
      },
      error: (err) => {
        this.showToast('error', err.error?.error || 'Failed to publish draft view.');
      }
    });
  }

  deleteSavedView(view: AnalyticsView): void {
    if (!view.id || !confirm(`Delete view "${view.name}"?`)) return;
    this.viewService.deleteView(view.id).subscribe({
      next: () => this.showToast('info', `View "${view.name}" deleted.`),
      error: (err) => this.showToast('error', err.error?.error || 'Failed to delete view.')
    });
  }

  toggleViewQueryExpanded(viewId: number): void {
    this.expandedViewQueries.update(map => ({ ...map, [viewId]: map[viewId] === false }));
  }

  copyViewQuery(queryText: string): void {
    navigator.clipboard?.writeText(queryText).then(() => {
      this.showToast('info', 'View query copied to clipboard!');
    }).catch(() => {});
  }

  runAnalyticsView(view: AnalyticsView): void {
    if (view.sourceType === 'DATAHUB' && view.connectionId) {
      this.setStudioTab('data_hub');
      setTimeout(() => {
        this.dataHubExplorerRef?.loadAndRunFromView({
          name: view.name,
          queryText: view.queryText,
          connectionId: view.connectionId,
          databaseName: view.databaseName,
          widgetConfig: view.widgetConfig
        });
      });
      this.showToast('info', `Running view "${view.name}" in Data Hub...`);
      return;
    }

    this.setStudioTab('ai_copilot');
    if (view.chartType && !['table', 'kpi'].includes(view.chartType)) {
      this.desiredVisualization.set(view.chartType);
    } else if (view.chartType) {
      this.desiredVisualization.set(view.chartType);
    }
    this.runQuery(view.queryText, view.chartType);
    this.showToast('info', `Executing query for view "${view.name}"...`);
  }

  addViewToDashboard(view: AnalyticsView): void {
    if (view.widgetConfig) {
      try {
        const parsed = JSON.parse(view.widgetConfig) as A2UIComponent;
        const cloned: A2UIComponent = {
          ...parsed,
          id: `view_${view.id || Date.now()}_${Date.now()}`,
          props: {
            ...(parsed.props || {}),
            title: view.name,
            colSpan: parsed.props?.colSpan || 6,
            widgetHeight: parsed.props?.widgetHeight || 340
          }
        };
        this.appendComponentToWorkspace(cloned);
        this.setStudioTab('canvas');
        this.showToast('success', `View "${view.name}" added to Canvas!`);
        return;
      } catch {
        // Fallback to running query
      }
    }
    this.runAnalyticsView(view);
  }

  // ==========================================================
  // WORKSPACE REDESIGN: MOUSE DRAG RESIZE & FLEXIBLE SIZING
  // ==========================================================
  selectWidget(compId: string, event?: MouseEvent) {
    if (!this.dashboardService.editMode()) return;
    if (event) event.stopPropagation();
    this.selectedWidgetId.set(this.selectedWidgetId() === compId ? null : compId);
  }

  startWidgetResize(event: MouseEvent, comp: A2UIComponent, mode: 'width' | 'height' | 'both') {
    if (!this.dashboardService.editMode()) return;
    event.preventDefault();
    event.stopPropagation();
    this.stopWidgetResize();

    this.selectedWidgetId.set(comp.id);
    const startX = event.clientX;
    const startY = event.clientY;
    const startColSpan = Number(comp.props?.colSpan) || 6;
    const startHeight = Number(comp.props?.widgetHeight) || 340;
    const gridWidth = this.canvasGridRef?.nativeElement?.getBoundingClientRect().width || 1100;
    const colWidth = Math.max(40, gridWidth / 12);

    this.resizingWidget.set({ compId: comp.id, mode, colSpan: startColSpan, height: startHeight });

    this.resizeMoveListener = (moveEvent: MouseEvent) => {
      let nextColSpan = startColSpan;
      let nextHeight = startHeight;

      if (mode === 'width' || mode === 'both') {
        const deltaCols = Math.round((moveEvent.clientX - startX) / colWidth);
        nextColSpan = Math.max(3, Math.min(12, startColSpan + deltaCols));
      }
      if (mode === 'height' || mode === 'both') {
        const deltaY = moveEvent.clientY - startY;
        nextHeight = Math.max(220, Math.min(800, Math.round((startHeight + deltaY) / 10) * 10));
      }

      this.resizingWidget.set({ compId: comp.id, mode, colSpan: nextColSpan, height: nextHeight });
      this.updateComponentProps(comp.id, (props) => {
        if (mode === 'width' || mode === 'both') props['colSpan'] = nextColSpan;
        if (mode === 'height' || mode === 'both') props['widgetHeight'] = nextHeight;
      });
    };

    this.resizeUpListener = () => {
      this.stopWidgetResize();
    };

    window.addEventListener('mousemove', this.resizeMoveListener);
    window.addEventListener('mouseup', this.resizeUpListener);
  }

  private stopWidgetResize() {
    if (this.resizeMoveListener) {
      window.removeEventListener('mousemove', this.resizeMoveListener);
      this.resizeMoveListener = null;
    }
    if (this.resizeUpListener) {
      window.removeEventListener('mouseup', this.resizeUpListener);
      this.resizeUpListener = null;
    }
    this.resizingWidget.set(null);
  }

  private updateComponentProps(compId: string, updater: (props: Record<string, any>) => void) {
    if (!this.dashboardService.editMode()) return;
    const activePage = this.dashboardService.activePage();
    if (!activePage) return;

    let updated = false;
    const nextComponents = activePage.page.components.map(c => {
      if (c.id !== compId) return c;
      updated = true;
      const nextProps = { ...(c.props || {}) };
      updater(nextProps);
      return { ...c, props: nextProps };
    });

    if (!updated) return;

    this.dashboardService.activePage.set({
      ...activePage,
      page: {
        ...activePage.page,
        components: nextComponents
      }
    });
    this.hasUnsavedChanges.set(true);
  }

  changeColSpan(compId: string, delta: number) {
    this.updateComponentProps(compId, (props) => {
      const currentSpan = Number(props['colSpan']) || 6;
      props['colSpan'] = Math.max(3, Math.min(12, currentSpan + delta));
    });
  }

  setColSpan(compId: string, cols: number) {
    this.updateComponentProps(compId, (props) => {
      props['colSpan'] = Math.max(3, Math.min(12, cols));
    });
  }

  changeWidgetHeight(compId: string, delta: number) {
    this.updateComponentProps(compId, (props) => {
      const currentHeight = Number(props['widgetHeight']) || 340;
      props['widgetHeight'] = Math.max(220, Math.min(700, currentHeight + delta));
    });
  }

  setWidgetHeight(compId: string, heightPx: number) {
    this.updateComponentProps(compId, (props) => {
      props['widgetHeight'] = Math.max(220, Math.min(700, heightPx));
    });
  }

  duplicateComponent(comp: A2UIComponent) {
    if (!this.dashboardService.editMode()) return;
    const copy: A2UIComponent = JSON.parse(JSON.stringify(comp));
    copy.id = `${copy.type}_${Date.now()}`;
    if (!copy.props) copy.props = {};
    copy.props.title = `${copy.props.title || 'Widget'} (Copy)`;
    this.appendComponentToWorkspace(copy);
    this.showToast('success', `Duplicated "${copy.props.title}"`);
  }

  moveComponentHorizontal(index: number, direction: 'left' | 'right') {
    if (!this.dashboardService.editMode()) return;
    const activePage = this.dashboardService.activePage();
    if (!activePage) return;

    const components = [...activePage.page.components];
    const targetIndex = direction === 'left' ? index - 1 : index + 1;

    if (targetIndex >= 0 && targetIndex < components.length) {
      const temp = components[index];
      components[index] = components[targetIndex];
      components[targetIndex] = temp;
      activePage.page.components = components;
      this.dashboardService.activePage.set({ ...activePage });
      this.hasUnsavedChanges.set(true);
    }
  }

  moveComponent(index: number, direction: 'up' | 'down') {
    if (!this.dashboardService.editMode()) return;
    const activePage = this.dashboardService.activePage();
    if (!activePage) return;

    const components = [...activePage.page.components];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    if (targetIndex >= 0 && targetIndex < components.length) {
      const temp = components[index];
      components[index] = components[targetIndex];
      components[targetIndex] = temp;
      activePage.page.components = components;
      this.dashboardService.activePage.set({ ...activePage });
      this.hasUnsavedChanges.set(true);
    }
  }

  // Drag & Drop
  onDragStart(event: DragEvent, index: number) {
    if (!this.dashboardService.editMode()) {
      event.preventDefault();
      return;
    }
    this.draggedIndex = index;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', index.toString());
    }
  }

  onDragOver(event: DragEvent, index: number) {
    if (!this.dashboardService.editMode()) return;
    event.preventDefault();
    this.dragOverIndex.set(index);
  }

  onDragLeave() {
    this.dragOverIndex.set(null);
  }

  onDrop(event: DragEvent, targetIndex: number) {
    if (!this.dashboardService.editMode()) return;
    event.preventDefault();
    this.dragOverIndex.set(null);
    if (this.draggedIndex === null || this.draggedIndex === targetIndex) {
      this.draggedIndex = null;
      return;
    }

    const activePage = this.dashboardService.activePage();
    if (!activePage) return;

    const components = [...activePage.page.components];
    const dragged = components[this.draggedIndex];
    components.splice(this.draggedIndex, 1);
    components.splice(targetIndex, 0, dragged);

    activePage.page.components = components;
    this.dashboardService.activePage.set({ ...activePage });
    this.hasUnsavedChanges.set(true);
    this.draggedIndex = null;
  }

  getColSpanClass(comp: A2UIComponent) {
    const raw = comp.props?.colSpan;
    let colSpan = raw !== undefined && raw !== null ? Number(raw) : NaN;
    if (!Number.isFinite(colSpan) || colSpan < 1 || colSpan > 12) {
      if (comp.type === 'google-map' || comp.type === 'link-analysis' || comp.type === 'network') {
        colSpan = 12;
      } else if (comp.type === 'map') {
        colSpan = 7;
      } else {
        colSpan = 6;
      }
    }

    const lgClasses: Record<number, string> = {
      1: 'lg:col-span-1',
      2: 'lg:col-span-2',
      3: 'lg:col-span-3',
      4: 'lg:col-span-4',
      5: 'lg:col-span-5',
      6: 'lg:col-span-6',
      7: 'lg:col-span-7',
      8: 'lg:col-span-8',
      9: 'lg:col-span-9',
      10: 'lg:col-span-10',
      11: 'lg:col-span-11',
      12: 'lg:col-span-12'
    };
    const mdClass = colSpan <= 6 ? 'md:col-span-6' : 'md:col-span-12';
    return `${mdClass} ${lgClasses[colSpan] || 'lg:col-span-6'}`;
  }

  // Preloaded Telecom 20 Charts Dataset Helper
  loadPreloadedTelecomDataset() {
    fetch('/telecom_20_charts_data.csv')
      .then(res => res.text())
      .then(csvText => {
        const file = new File([csvText], 'telecom_20_charts_data.csv', { type: 'text/csv' });
        this.dashboardService.loading.set(true);
        this.datasetService.uploadDataset(file).subscribe({
          next: (ds) => {
            this.dashboardService.loading.set(false);
            this.loadDatasets();
            this.showToast('success', `Telecom 20 Charts Dataset "${ds.tableName}" preloaded and active!`);
            this.previewDataset(ds);
          },
          error: (err) => {
            this.dashboardService.loading.set(false);
            console.error('Failed to preload dataset:', err);
            this.showToast('error', 'Preloading dataset failed. Try manual upload in Data Hub.');
          }
        });
      })
      .catch(err => {
        console.error('Failed to fetch telecom dataset:', err);
        this.showToast('info', 'Telecom dataset ready in Data Hub.');
      });
  }

  switchTenant(tenant: string) {
    this.selectedTenant.set(tenant);
    localStorage.setItem('tenantId', tenant);
    this.dashboardService.tenantId.set(tenant);
    this.dashboardService.activeDashboard.set(null);
    this.lastQueryResponse.set(null);
    this.datasourceService.reset();
    this.viewService.reset();
    this.dashboardService.loadDashboards();
    this.loadDatasets();
    this.queryService.loadQueries();
    this.viewService.loadViews();
    this.datasourceService.fetchDataSources().subscribe({ error: () => {} });
    this.semanticService.fetchMetrics().subscribe();
    this.semanticService.fetchDimensions().subscribe();
    this.autonomousService.fetchAnomalies().subscribe();
    this.autonomousService.fetchActionHistory().subscribe();
    this.runQuery(this.sqlEditorValue());
  }

  loadDatasets() {
    this.datasetService.getDatasets().subscribe({
      next: (data) => this.datasets.set(data),
      error: (err) => console.error('Failed to load datasets', err)
    });
  }

  onCsvUpload(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;

    this.dashboardService.loading.set(true);
    this.datasetService.uploadDataset(file).subscribe({
      next: (ds) => {
        this.dashboardService.loading.set(false);
        this.loadDatasets();
        this.showToast('success', `Dataset "${ds.tableName}" uploaded successfully!`);
        event.target.value = '';
      },
      error: (err) => {
        this.dashboardService.loading.set(false);
        console.error('Upload failed:', err);
        this.dashboardService.error.set(err.error?.error || 'CSV upload failed.');
        event.target.value = '';
      }
    });
  }

  previewDataset(ds: CustomDataset) {
    this.datasetService.getDatasetPreview(ds.id).subscribe({
      next: (res) => {
        this.activePreviewDataset.set(res.dataset);
        this.previewRows.set(res.preview);
        
        try {
          this.activePreviewSchema.set(JSON.parse(res.dataset.schemaJson));
        } catch (e) {
          this.activePreviewSchema.set({});
        }

        if (res.preview.length > 0) {
          this.previewColumns.set(Object.keys(res.preview[0]));
        } else {
          try {
            const schema = JSON.parse(res.dataset.schemaJson);
            this.previewColumns.set(Object.keys(schema));
          } catch (e) {
            this.previewColumns.set([]);
          }
        }
        this.activeStudioTab.set('data_hub');
      },
      error: (err) => {
        console.error('Failed to get preview', err);
        this.dashboardService.error.set(err.error?.error || 'Failed to load dataset preview.');
      }
    });
  }

  deleteDataset(ds: CustomDataset, event: MouseEvent) {
    event.stopPropagation();
    if (!confirm(`Are you sure you want to delete dataset "${ds.tableName}"?`)) return;

    this.datasetService.deleteDataset(ds.id).subscribe({
      next: () => {
        if (this.activePreviewDataset()?.id === ds.id) {
          this.activePreviewDataset.set(null);
        }
        this.loadDatasets();
        this.showToast('info', `Dataset "${ds.tableName}" deleted.`);
      },
      error: (err) => {
        console.error('Deletion failed:', err);
        this.dashboardService.error.set(err.error?.error || 'Dataset deletion failed.');
      }
    });
  }

  closePreview() {
    this.activePreviewDataset.set(null);
  }

  // Workspace Actions
  toggleWorkspaceMenu(event?: MouseEvent) {
    if (event) event.stopPropagation();
    this.workspaceMenuOpen.update(v => !v);
  }

  closeWorkspaceMenu() {
    this.workspaceMenuOpen.set(false);
  }

  showToast(type: 'success' | 'error' | 'info', text: string) {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastMessage.set({ type, text });
    this.toastTimeout = setTimeout(() => this.toastMessage.set(null), 3500);
  }

  onSaveWorkspaceFromMenu() {
    this.closeWorkspaceMenu();
    const activeDb = this.dashboardService.activeDashboard();
    if (activeDb && activeDb.id) {
      this.saveWorkspace();
    } else {
      this.openSaveAsModal();
    }
  }

  openSaveAsModal() {
    this.closeWorkspaceMenu();
    const activeDb = this.dashboardService.activeDashboard();
    const activePage = this.dashboardService.activePage();
    const defaultName = activeDb?.name || activePage?.page?.title || 'New Workspace';
    this.saveAsName.set(defaultName);
    this.showSaveAsModal.set(true);
  }

  closeSaveAsModal() {
    this.showSaveAsModal.set(false);
    this.saveAsName.set('');
  }

  confirmSaveAs() {
    const name = this.saveAsName().trim();
    if (!name) return;

    const page = this.dashboardService.activePage();
    const components = page ? page.page.components : [];
    const layoutStr = JSON.stringify(components);

    this.isSaving.set(true);
    this.dashboardService.saveWorkspace(name, layoutStr).subscribe({
      next: (savedDb) => {
        this.isSaving.set(false);
        this.closeSaveAsModal();
        this.hasUnsavedChanges.set(false);
        this.selectDashboard(savedDb);
        this.showToast('success', `Workspace "${savedDb.name}" saved to database!`);
      },
      error: (err) => {
        this.isSaving.set(false);
        console.error('Failed to save workspace:', err);
        this.showToast('error', err.error?.error || 'Failed to save workspace.');
      }
    });
  }

  reloadWorkspaceFromDb() {
    const activeDb = this.dashboardService.activeDashboard();
    if (!activeDb || !activeDb.id) return;
    this.dashboardService.loadDashboards();
    this.selectDashboard(activeDb);
    this.hasUnsavedChanges.set(false);
    this.showToast('success', `Workspace "${activeDb.name}" reloaded.`);
  }

  selectDashboard(db: DashboardConfig | null) {
    this.dashboardService.activeDashboard.set(db);
    this.dashboardService.editMode.set(false);
    this.lastQueryResponse.set(null);
    this.hasUnsavedChanges.set(false);
    this.workspaceMenuOpen.set(false);
    this.selectedWidgetId.set(null);
    this.draggedIndex = null;
    this.dragOverIndex.set(null);

    if (!db) {
      this.dashboardService.activePage.set(null);
      this.dashboardService.setStoredActiveWorkspaceId(null);
      return;
    }

    if (db.id) {
      this.dashboardService.setStoredActiveWorkspaceId(db.id);
    }

    const components = this.dashboardService.parseLayoutComponents(db.layoutConfig);
    const pageResponse: A2UIResponse = {
      version: '1.0.0',
      page: {
        title: db.name,
        layout: 'grid',
        components: components
      },
      actions: []
    };
    this.dashboardService.activePage.set(pageResponse);
  }

  createWorkspace() {
    const name = this.newDashboardName().trim();
    if (!name) return;

    this.isSaving.set(true);
    this.dashboardService.createDashboard(name).subscribe({
      next: (newDb) => {
        this.isSaving.set(false);
        this.newDashboardName.set('');
        this.selectDashboard(newDb);
        this.dashboardService.editMode.set(true);
        this.showToast('success', `Workspace "${newDb.name}" created! Drag edges on widgets to resize.`);
      },
      error: (err) => {
        this.isSaving.set(false);
        console.error('Failed to create dashboard:', err);
        this.showToast('error', 'Failed to create workspace.');
      }
    });
  }

  saveWorkspace() {
    const db = this.dashboardService.activeDashboard();
    const page = this.dashboardService.activePage();
    if (!db || !db.id) {
      this.openSaveAsModal();
      return;
    }

    const components = page ? page.page.components : [];
    const layoutStr = JSON.stringify(components);

    this.isSaving.set(true);
    this.dashboardService.saveWorkspace(db.name, layoutStr, db.id).subscribe({
      next: (updatedDb) => {
        this.isSaving.set(false);
        this.hasUnsavedChanges.set(false);
        this.dashboardService.editMode.set(false);
        this.selectDashboard(updatedDb);
        this.showToast('success', `Workspace "${updatedDb.name}" saved!`);
      },
      error: (err) => {
        this.isSaving.set(false);
        console.error('Failed to save dashboard:', err);
        this.showToast('error', err.error?.error || 'Failed to save workspace.');
      }
    });
  }

  deleteWorkspace() {
    const db = this.dashboardService.activeDashboard();
    if (!db || !db.id) return;

    if (!confirm(`Are you sure you want to delete dashboard "${db.name}"?`)) return;

    this.dashboardService.deleteDashboard(db.id).subscribe({
      next: () => {
        const remaining = this.dashboardService.dashboards();
        if (remaining.length > 0) {
          this.selectDashboard(remaining[0]);
        } else {
          this.selectDashboard(null);
        }
        this.showToast('info', 'Workspace deleted.');
      },
      error: (err) => {
        console.error('Failed to delete dashboard:', err);
      }
    });
  }

  toggleEditMode() {
    const next = !this.dashboardService.editMode();
    this.dashboardService.editMode.set(next);
    if (!next) {
      this.selectedWidgetId.set(null);
      this.draggedIndex = null;
      this.dragOverIndex.set(null);
    }
  }

  addChartFromGallery(chartDef: any) {
    const newComp: A2UIComponent = {
      id: `widget_${chartDef.type}_${Date.now()}`,
      type: 'chart',
      props: {
        ...chartDef.sampleProps,
        colSpan: 6,
        widgetHeight: 340
      }
    };
    this.appendComponentToWorkspace(newComp);
    this.showToast('success', `Added "${chartDef.name}" to your workspace!`);
    this.activeStudioTab.set('canvas');
  }

  addGoogleMapToWorkspace() {
    const newComp: A2UIComponent = {
      id: `widget_google_map_${Date.now()}`,
      type: 'google-map',
      props: {
        title: 'Google Maps Telecom Geospatial Center',
        colSpan: 12,
        widgetHeight: 480
      }
    };
    this.appendComponentToWorkspace(newComp);
    this.showToast('success', 'Google Map added to your active workspace!');
    this.activeStudioTab.set('canvas');
  }

  addLinkAnalysisToWorkspace() {
    const newComp: A2UIComponent = {
      id: `widget_link_analysis_${Date.now()}`,
      type: 'link-analysis',
      props: {
        title: 'Telecom Link Analysis & Relationship Graph',
        colSpan: 12,
        widgetHeight: 480
      }
    };
    this.appendComponentToWorkspace(newComp);
    this.showToast('success', 'Link Analysis Graph added to your active workspace!');
    this.activeStudioTab.set('canvas');
  }

  private appendComponentToWorkspace(comp: A2UIComponent) {
    const activeDb = this.dashboardService.activeDashboard();
    let activePage = this.dashboardService.activePage();
    if (!activePage) {
      const baseComps = activeDb ? this.dashboardService.parseLayoutComponents(activeDb.layoutConfig) : [];
      activePage = {
        version: '1.0.0',
        page: {
          title: activeDb?.name || 'Studio Canvas',
          layout: 'grid',
          components: baseComps
        },
        actions: []
      };
    }
    const updatedComponents = [...activePage.page.components, comp];
    this.dashboardService.activePage.set({
      ...activePage,
      page: {
        ...activePage.page,
        components: updatedComponents
      }
    });
    this.dashboardService.editMode.set(true);
    this.selectedWidgetId.set(comp.id);

    if (this.dashboardService.token()) {
      const targetName = activeDb?.name || activePage.page.title || 'My Analytics Workspace';
      this.dashboardService.saveWorkspace(targetName, JSON.stringify(updatedComponents), activeDb?.id).subscribe({
        next: () => {
          this.hasUnsavedChanges.set(false);
        },
        error: () => {
          this.hasUnsavedChanges.set(true);
        }
      });
    } else {
      this.hasUnsavedChanges.set(true);
    }
  }

  addToDashboard() {
    const activeDb = this.dashboardService.activeDashboard();
    const sourceRes = this.lastQueryResponse() || this.dashboardService.activePage();
    if (!sourceRes || !sourceRes.page?.components?.length) return;

    const existingComponents = activeDb ? this.getCanvasComponentsForDashboard(activeDb) : [];

    const newComponents = sourceRes.page.components.map(comp => {
      const copy = JSON.parse(JSON.stringify(comp));
      if (!copy.props) copy.props = {};
      if (!copy.props.colSpan) {
        copy.props.colSpan = copy.type === 'map' || copy.type === 'google-map' || copy.type === 'link-analysis' ? 12 : (copy.type === 'table' ? 6 : 6);
      }
      if (!copy.props.widgetHeight) {
        copy.props.widgetHeight = 340;
      }
      copy.id = `${copy.id}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      return copy;
    });

    const mergedComponents = [...existingComponents, ...newComponents];
    const targetName = activeDb?.name || sourceRes.page.title || 'My Analytics Workspace';

    this.isSaving.set(true);
    this.dashboardService.saveWorkspace(targetName, JSON.stringify(mergedComponents), activeDb?.id).subscribe({
      next: (savedDb) => {
        this.isSaving.set(false);
        this.selectDashboard(savedDb);
        this.lastQueryResponse.set(null);
        this.setStudioTab('canvas');
        this.showToast('success', `Saved to workspace "${savedDb.name}"!`);
      },
      error: (err) => {
        this.isSaving.set(false);
        console.error('Failed to add components to dashboard:', err);
        this.showToast('error', err.error?.error || 'Failed to save chart to dashboard.');
      }
    });
  }

  removeComponent(compId: string) {
    if (!this.dashboardService.editMode()) return;
    const activePage = this.dashboardService.activePage();
    if (!activePage) return;

    this.dashboardService.activePage.set({
      ...activePage,
      page: {
        ...activePage.page,
        components: activePage.page.components.filter(c => c.id !== compId)
      }
    });
    this.hasUnsavedChanges.set(true);
    if (this.selectedWidgetId() === compId) {
      this.selectedWidgetId.set(null);
    }
  }

  exportWorkspaceAsJson() {
    const page = this.dashboardService.activePage();
    if (!page) return;
    const blob = new Blob([JSON.stringify(page, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `telemind-workspace-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('success', 'Workspace exported as JSON.');
  }

  exportCurrentView() {
    window.print();
  }

  // Sample data generators for immediate gallery rendering
  private generateSampleTrend() {
    return [
      { date: '2026-06-15', amount: 3400 },
      { date: '2026-06-18', amount: 4800 },
      { date: '2026-06-21', amount: 4200 },
      { date: '2026-06-24', amount: 6500 },
      { date: '2026-06-27', amount: 5800 },
      { date: '2026-06-30', amount: 7200 },
      { date: '2026-07-04', amount: 8100 },
      { date: '2026-07-08', amount: 9500 }
    ];
  }

  private generateSampleRegions() {
    return [
      { region: 'Kabul Metro', amount: 78500 },
      { region: 'Herat West', amount: 46200 },
      { region: 'Mazar North', amount: 39800 },
      { region: 'Kandahar South', amount: 31200 },
      { region: 'Jalalabad East', amount: 26500 },
      { region: 'Kunduz Hub', amount: 18400 }
    ];
  }

  private generateSampleUsage() {
    return [
      { region: 'Kabul', tower: 'KBL-01', data_mb: 18400, voice_minutes: 2100, amount: 8400 },
      { region: 'Kabul', tower: 'KBL-02', data_mb: 14200, voice_minutes: 1800, amount: 6200 },
      { region: 'Herat', tower: 'HRT-01', data_mb: 11200, voice_minutes: 1300, amount: 4900 },
      { region: 'Mazar', tower: 'MZR-01', data_mb: 14300, voice_minutes: 1650, amount: 5900 },
      { region: 'Kandahar', tower: 'KDH-01', data_mb: 8900, voice_minutes: 980, amount: 3800 }
    ];
  }

  private generateSamplePlans() {
    return [
      { plan: 'Postpaid Unlimited', count: 42000 },
      { plan: 'Prepaid Monthly', count: 78000 },
      { plan: 'Postpaid Corporate', count: 24000 },
      { plan: 'Prepaid Daily', count: 18000 },
      { plan: '5G Data Bundle', count: 35000 }
    ];
  }

  private generateSampleScatter() {
    return [
      { msisdn: 'KBL-VIP-01', recharge_amount: 1500, amount: 18200 },
      { msisdn: 'HRT-USR-02', recharge_amount: 500, amount: 6400 },
      { msisdn: 'MZR-CORP-03', recharge_amount: 2500, amount: 28500 },
      { msisdn: 'KDH-USR-04', recharge_amount: 350, amount: 4100 },
      { msisdn: 'JLD-VIP-05', recharge_amount: 3000, amount: 34000 }
    ];
  }
}

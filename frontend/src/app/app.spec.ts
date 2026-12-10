import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { App } from './app';
import { DashboardService, DashboardConfig } from './core/services/dashboard.service';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h2')?.textContent).toContain('TeleMind');
  });

  it('should not open edit options when clicking a widget on a saved dashboard unless edit mode is active', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const dashboardService = TestBed.inject(DashboardService);

    dashboardService.token.set('test-token');
    fixture.detectChanges();
    await fixture.whenStable();

    const savedDashboard: DashboardConfig = {
      id: 99,
      name: 'Saved Operations Dashboard',
      layoutConfig: JSON.stringify([
        {
          id: 'widget_1',
          type: 'kpi',
          props: { title: 'Revenue', value: 12500, colSpan: 6, widgetHeight: 260 }
        }
      ])
    };

    app.selectDashboard(savedDashboard);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(dashboardService.editMode()).toBe(false);
    expect(app.selectedWidgetId()).toBeNull();

    // Clicking the rendered widget card in view mode must not open edit controls
    const cardEl = compiled.querySelector('a2ui-kpi')?.parentElement as HTMLElement | null;
    expect(cardEl).not.toBeNull();
    cardEl?.click();
    app.setColSpan('widget_1', 12);
    app.setWidgetHeight('widget_1', 480);
    fixture.detectChanges();

    expect(app.selectedWidgetId()).toBeNull();
    expect(compiled.textContent).not.toContain('Adjust Selected Chart Size:');
    expect(compiled.querySelector('[title="Drag to reposition widget"]')).toBeNull();

    const comp = dashboardService.activePage()?.page.components[0];
    expect(comp?.props.colSpan).toBe(6);
    expect(comp?.props.widgetHeight).toBe(260);

    // Enable edit mode: now clicking selects widget and allows customization
    app.toggleEditMode();
    fixture.detectChanges();
    cardEl?.click();
    app.setColSpan('widget_1', 12);
    app.setWidgetHeight('widget_1', 480);
    fixture.detectChanges();

    expect(dashboardService.editMode()).toBe(true);
    expect(app.selectedWidgetId()).toBe('widget_1');
    expect(compiled.textContent).toContain('Adjust Selected Chart Size:');
    expect(compiled.querySelector('[title="Drag to reposition widget"]')).not.toBeNull();
    expect(dashboardService.activePage()?.page.components[0].props.colSpan).toBe(12);
    expect(dashboardService.activePage()?.page.components[0].props.widgetHeight).toBe(480);

    // Exiting edit mode clears selection and hides edit controls
    app.toggleEditMode();
    fixture.detectChanges();

    expect(dashboardService.editMode()).toBe(false);
    expect(app.selectedWidgetId()).toBeNull();
    expect(compiled.textContent).not.toContain('Adjust Selected Chart Size:');
    expect(compiled.querySelector('[title="Drag to reposition widget"]')).toBeNull();
  });

  it('should save chart to target dashboard even when select emits string ID and preserve existing widgets', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const dashboardService = TestBed.inject(DashboardService);
    const httpMock = TestBed.inject(HttpTestingController);

    dashboardService.token.set('test-token');
    const targetDb: DashboardConfig = {
      id: 42,
      name: 'Target Revenue Dashboard',
      tenantId: 'tenant_1',
      layoutConfig: JSON.stringify([
        { id: 'existing_1', type: 'kpi', props: { title: 'Existing KPI', value: 100 } }
      ])
    };
    dashboardService.dashboards.set([targetDb]);
    app.selectDashboard(targetDb);

    // Simulate a copilot query result
    app.lastQueryResponse.set({
      version: '1.0.0',
      page: {
        title: 'AI Query Result',
        layout: 'grid',
        components: [
          { id: 'ai_chart_1', type: 'chart', props: { chartType: 'bar', title: 'New AI Chart', data: [{ region: 'Kabul', amount: 500 }] } }
        ]
      },
      actions: []
    });

    // Open Save Chart Modal and simulate <select> (change) passing string '42'
    app.openSaveChartModal(app.lastQueryResponse()!.page.components[0]);
    app.setChartTargetDashboardId('42');
    expect(app.chartTargetDashboardId()).toBe(42);

    app.confirmSaveChartToDashboard();

    const req = httpMock.expectOne('http://localhost:8080/api/dashboards/save');
    expect(req.request.method).toBe('POST');
    expect(req.request.body.id).toBe(42);
    const savedLayout = JSON.parse(req.request.body.layoutConfig);
    expect(savedLayout.length).toBe(2);
    expect(savedLayout[0].id).toBe('existing_1');
    expect(savedLayout[1].props.title).toBe('New AI Chart');

    req.flush({
      ...targetDb,
      layoutConfig: req.request.body.layoutConfig
    });

    expect(app.showSaveChartModal()).toBe(false);
    expect(app.activeStudioTab()).toBe('canvas');
    expect(dashboardService.activePage()?.page.components.length).toBe(2);
  });

  it('should propagate error when saving workspace to backend fails instead of faking success', () => {
    const dashboardService = TestBed.inject(DashboardService);
    const httpMock = TestBed.inject(HttpTestingController);

    let receivedError = false;
    let receivedSuccess = false;
    dashboardService.saveWorkspace('Fail Workspace', '[]').subscribe({
      next: () => { receivedSuccess = true; },
      error: () => { receivedError = true; }
    });

    const req = httpMock.expectOne('http://localhost:8080/api/dashboards/save');
    req.flush({ error: 'Database unavailable' }, { status: 500, statusText: 'Internal Server Error' });

    expect(receivedSuccess).toBe(false);
    expect(receivedError).toBe(true);
  });

  it('should resize chart and table widgets via mouse drag events in edit mode', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const dashboardService = TestBed.inject(DashboardService);

    dashboardService.token.set('test-token');
    const db: DashboardConfig = {
      id: 55,
      name: 'Resize Test Dashboard',
      layoutConfig: JSON.stringify([
        { id: 'chart_1', type: 'chart', props: { chartType: 'bar', title: 'Rev Chart', colSpan: 6, widgetHeight: 340, data: [] } },
        { id: 'table_1', type: 'table', props: { title: 'Rev Table', colSpan: 6, widgetHeight: 340, data: [] } }
      ])
    };
    app.selectDashboard(db);
    app.toggleEditMode();
    fixture.detectChanges();

    const chartComp = dashboardService.activePage()!.page.components[0];
    const startEvent = new MouseEvent('mousedown', { clientX: 500, clientY: 300, bubbles: true });
    app.startWidgetResize(startEvent, chartComp, 'both');

    // Drag right by ~275px (~3 cols on 1100px fallback grid) and down by 120px
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 775, clientY: 420 }));
    window.dispatchEvent(new MouseEvent('mouseup'));
    fixture.detectChanges();

    const updatedChart = dashboardService.activePage()!.page.components[0];
    expect(updatedChart.props.colSpan).toBeGreaterThan(6);
    expect(updatedChart.props.widgetHeight).toBe(460);
    expect(app.resizingWidget()).toBeNull();
    expect(app.hasUnsavedChanges()).toBe(true);
  });

  it('should create draft/saved views and display queries against views', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const dashboardService = TestBed.inject(DashboardService);
    const httpMock = TestBed.inject(HttpTestingController);

    dashboardService.token.set('test-token');
    app.openCreateViewModal();
    app.viewFormName.set('Regional Churn Draft');
    app.viewFormQueryText.set('SELECT region, COUNT(*) AS churned FROM subscriber WHERE status = \'Inactive\' GROUP BY region;');
    app.viewFormChartType.set('bar');

    app.saveViewModal('DRAFT');

    const createReq = httpMock.expectOne('http://localhost:8080/api/views');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body.status).toBe('DRAFT');
    expect(createReq.request.body.queryText).toContain('SELECT region');

    createReq.flush({
      id: 10,
      name: 'Regional Churn Draft',
      queryText: createReq.request.body.queryText,
      queryType: 'SQL',
      sourceType: 'AI_COPILOT',
      chartType: 'bar',
      status: 'DRAFT',
      updatedAt: new Date().toISOString()
    });

    app.setStudioTab('views');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Regional Churn Draft');
    expect(compiled.textContent).toContain('Query Against View');
    expect(compiled.textContent).toContain('SELECT region, COUNT(*) AS churned');
    expect(app.filteredViews().length).toBe(1);
  });
});

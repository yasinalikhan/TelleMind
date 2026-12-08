import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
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
});

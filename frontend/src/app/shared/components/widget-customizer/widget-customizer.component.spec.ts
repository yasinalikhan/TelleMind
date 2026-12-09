import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { WidgetCustomizerComponent } from './widget-customizer.component';
import { A2UIComponent } from '../../../core/models/a2ui.model';

describe('WidgetCustomizerComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WidgetCustomizerComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
  });

  const sampleChartComponent: A2UIComponent = {
    id: 'test_chart_1',
    type: 'chart',
    props: {
      chartType: 'bar',
      title: 'Revenue by Region',
      xAxis: 'region',
      yAxis: 'amount',
      data: [
        { region: 'Kabul', amount: 25000, orders: 120 },
        { region: 'Herat', amount: 15000, orders: 80 },
        { region: 'Mazar', amount: 19000, orders: 95 }
      ]
    }
  };

  it('should switch between chart types, table, and kpi while preserving data', () => {
    const fixture = TestBed.createComponent(WidgetCustomizerComponent);
    fixture.componentRef.setInput('component', sampleChartComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    expect(comp.draft().type).toBe('chart');
    expect(comp.availableColumns()).toEqual(['region', 'amount', 'orders']);

    comp.switchToComponentType('chart', 'treemap');
    expect(comp.draft().type).toBe('chart');
    expect(comp.draft().props.chartType).toBe('treemap');

    comp.switchToComponentType('table');
    expect(comp.draft().type).toBe('table');
    expect(comp.draft().props.columns).toEqual(['region', 'amount', 'orders']);

    comp.switchToComponentType('kpi');
    expect(comp.draft().type).toBe('kpi');
    expect(comp.draft().props.valueKey).toBe('amount');
  });

  it('should customize table column visibility, order, aliases, and formats', () => {
    const fixture = TestBed.createComponent(WidgetCustomizerComponent);
    fixture.componentRef.setInput('component', sampleChartComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    comp.switchToComponentType('table');

    // Toggle off 'orders'
    comp.toggleTableColumn('orders');
    expect(comp.draft().props.columns).toEqual(['region', 'amount']);

    // Reorder 'amount' above 'region'
    comp.moveTableColumn('amount', -1);
    expect(comp.draft().props.columns).toEqual(['amount', 'region']);

    // Rename header & set format
    comp.setColumnAlias('amount', 'Total Revenue');
    comp.setColumnFormatSetting('amount', 'currency');
    expect(comp.draft().props.columnLabels).toEqual({ amount: 'Total Revenue' });
    expect(comp.draft().props.columnFormats).toEqual({ amount: 'currency' });
  });

  it('should customize chart axes, theme, sort order, and emit apply', () => {
    const fixture = TestBed.createComponent(WidgetCustomizerComponent);
    fixture.componentRef.setInput('component', sampleChartComponent);
    fixture.detectChanges();

    const comp = fixture.componentInstance;
    let applied: A2UIComponent | null = null;
    comp.apply.subscribe((val: A2UIComponent) => {
      applied = val;
    });

    comp.updateAxisKey('y', 'orders');
    comp.updateProp('colorTheme', 'emerald');
    comp.updateProp('sortBy', 'value_desc');
    comp.updateProp('showDataLabels', true);
    fixture.detectChanges();

    expect(comp.draft().props.yAxis).toBe('orders');
    expect(comp.draft().props.colorTheme).toBe('emerald');
    expect(comp.draft().props.sortBy).toBe('value_desc');
    expect(comp.draft().props.showDataLabels).toBe(true);

    comp.apply.emit(comp.draft());
    expect(applied).not.toBeNull();
    expect(applied!.props.yAxis).toBe('orders');
  });
});

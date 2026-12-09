import { Component, input, output, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { A2UIComponent } from '../../../core/models/a2ui.model';
import { ChartComponent } from '../a2ui-chart/chart.component';
import { TableComponent, TableColumnFormat } from '../a2ui-table/table.component';
import { KpiComponent } from '../a2ui-kpi/kpi.component';
import { MapComponent } from '../a2ui-map/map.component';

export interface ChartTypeOption {
  id: string;
  label: string;
  icon: string;
  group: 'popular' | 'compare' | 'dist' | 'flow' | 'kpi';
}

export const CHART_TYPE_OPTIONS: ChartTypeOption[] = [
  { id: 'bar', label: 'Bar / Column', icon: '📊', group: 'popular' },
  { id: 'horizontal_bar', label: 'Horizontal Bar', icon: '🏆', group: 'popular' },
  { id: 'line', label: 'Line Trend', icon: '📈', group: 'popular' },
  { id: 'area', label: 'Area Trend', icon: '🌊', group: 'popular' },
  { id: 'pie', label: 'Pie Chart', icon: '🥧', group: 'popular' },
  { id: 'donut', label: 'Donut Chart', icon: '🍩', group: 'popular' },
  { id: 'stacked_bar', label: 'Stacked Bar', icon: '📶', group: 'compare' },
  { id: 'stacked_area', label: 'Stacked Area', icon: '📉', group: 'compare' },
  { id: 'radar', label: 'Radar / Spider', icon: '🕸️', group: 'compare' },
  { id: 'treemap', label: 'Treemap', icon: '🗂️', group: 'compare' },
  { id: 'scatter', label: 'Scatter Plot', icon: '⁖', group: 'dist' },
  { id: 'bubble', label: 'Bubble Chart', icon: '🫧', group: 'dist' },
  { id: 'heatmap', label: 'Heatmap Matrix', icon: '🔥', group: 'dist' },
  { id: 'boxplot', label: 'Box & Whisker', icon: '📦', group: 'dist' },
  { id: 'candlestick', label: 'Candlestick', icon: '🕯️', group: 'dist' },
  { id: 'polar', label: 'Polar Rose', icon: '🌹', group: 'dist' },
  { id: 'funnel', label: 'Funnel', icon: '⏳', group: 'flow' },
  { id: 'waterfall', label: 'Waterfall', icon: '🪜', group: 'flow' },
  { id: 'sankey', label: 'Sankey Flow', icon: '🔀', group: 'flow' },
  { id: 'chord', label: 'Chord Matrix', icon: '⭕', group: 'flow' },
  { id: 'gauge', label: 'Gauge Meter', icon: '⏱️', group: 'kpi' },
  { id: 'bullet', label: 'Bullet SLA', icon: '🎯', group: 'kpi' },
  { id: 'sparkline', label: 'Sparkline Card', icon: '⚡', group: 'kpi' }
];

@Component({
  selector: 'app-widget-customizer',
  standalone: true,
  imports: [CommonModule, FormsModule, ChartComponent, TableComponent, KpiComponent, MapComponent],
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div class="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-white/15 bg-[#0b1024] shadow-2xl flex flex-col overflow-hidden">

        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-white/10 bg-slate-950/70 flex items-center justify-between gap-4">
          <div class="flex items-center gap-3 min-w-0">
            <div class="h-9 w-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-cyan-400 flex items-center justify-center text-white text-base shadow-lg shrink-0">
              🎛️
            </div>
            <div class="min-w-0">
              <h3 class="text-sm sm:text-base font-bold text-white truncate">
                Customize {{ draft().type === 'table' ? 'Table' : draft().type === 'kpi' ? 'KPI Card' : draft().type === 'map' ? 'Geo Map' : 'Chart' }}
              </h3>
              <p class="text-[11px] text-slate-400 truncate">
                Switch between any Chart, Table, KPI, or Map and customize columns, axes, colors & formatting live.
              </p>
            </div>
          </div>

          <button (click)="close.emit()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold border border-white/10">
            ✕ Close
          </button>
        </div>

        <!-- Body: Left Controls + Right Live Preview -->
        <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">

          <!-- LEFT PANEL: CONFIGURATION CONTROLS (5 Cols) -->
          <div class="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col min-h-0 bg-slate-950/40">
            <!-- Sub-Tabs -->
            <div class="grid grid-cols-3 gap-1 p-2 border-b border-white/10 bg-slate-950/70 text-xs">
              <button (click)="activeTab.set('type')"
                      [class.bg-indigo-600]="activeTab() === 'type'"
                      [class.text-white]="activeTab() === 'type'"
                      [class.text-slate-400]="activeTab() !== 'type'"
                      class="py-2 px-2 rounded-lg font-bold transition-colors text-center">
                1. Type
              </button>
              <button (click)="activeTab.set('data')"
                      [class.bg-indigo-600]="activeTab() === 'data'"
                      [class.text-white]="activeTab() === 'data'"
                      [class.text-slate-400]="activeTab() !== 'data'"
                      class="py-2 px-2 rounded-lg font-bold transition-colors text-center">
                2. Data & Cols
              </button>
              <button (click)="activeTab.set('style')"
                      [class.bg-indigo-600]="activeTab() === 'style'"
                      [class.text-white]="activeTab() === 'style'"
                      [class.text-slate-400]="activeTab() !== 'style'"
                      class="py-2 px-2 rounded-lg font-bold transition-colors text-center">
                3. Style
              </button>
            </div>

            <!-- Scrollable Tab Content -->
            <div class="flex-1 overflow-y-auto p-4 space-y-4 text-xs">

              <!-- TAB 1: VISUALIZATION TYPE -->
              @if (activeTab() === 'type') {
                <div>
                  <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">Primary Display Mode</span>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button (click)="switchToComponentType('chart', draft().props?.chartType || 'bar')"
                            [class.bg-indigo-600]="draft().type === 'chart'"
                            [class.border-indigo-400]="draft().type === 'chart'"
                            [class.text-white]="draft().type === 'chart'"
                            class="p-2.5 rounded-xl border border-white/10 bg-slate-900/70 hover:border-indigo-500/50 text-slate-300 font-bold flex flex-col items-center gap-1 transition-all">
                      <span class="text-base">📊</span>
                      <span class="text-[11px]">Chart</span>
                    </button>
                    <button (click)="switchToComponentType('table')"
                            [class.bg-cyan-600]="draft().type === 'table'"
                            [class.border-cyan-400]="draft().type === 'table'"
                            [class.text-white]="draft().type === 'table'"
                            class="p-2.5 rounded-xl border border-white/10 bg-slate-900/70 hover:border-cyan-500/50 text-slate-300 font-bold flex flex-col items-center gap-1 transition-all">
                      <span class="text-base">📋</span>
                      <span class="text-[11px]">Table</span>
                    </button>
                    <button (click)="switchToComponentType('kpi')"
                            [class.bg-emerald-600]="draft().type === 'kpi'"
                            [class.border-emerald-400]="draft().type === 'kpi'"
                            [class.text-white]="draft().type === 'kpi'"
                            class="p-2.5 rounded-xl border border-white/10 bg-slate-900/70 hover:border-emerald-500/50 text-slate-300 font-bold flex flex-col items-center gap-1 transition-all">
                      <span class="text-base">🔢</span>
                      <span class="text-[11px]">KPI Card</span>
                    </button>
                    <button (click)="switchToComponentType('map')"
                            [class.bg-purple-600]="draft().type === 'map'"
                            [class.border-purple-400]="draft().type === 'map'"
                            [class.text-white]="draft().type === 'map'"
                            class="p-2.5 rounded-xl border border-white/10 bg-slate-900/70 hover:border-purple-500/50 text-slate-300 font-bold flex flex-col items-center gap-1 transition-all">
                      <span class="text-base">🗺️</span>
                      <span class="text-[11px]">Geo Map</span>
                    </button>
                  </div>
                </div>

                <div>
                  <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">All Chart Types (23 Visualizations)</span>
                  <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    @for (opt of chartOptions; track opt.id) {
                      <button (click)="switchToComponentType('chart', opt.id)"
                              [class.bg-indigo-600]="draft().type === 'chart' && (draft().props?.chartType || 'line') === opt.id"
                              [class.border-indigo-400]="draft().type === 'chart' && (draft().props?.chartType || 'line') === opt.id"
                              [class.text-white]="draft().type === 'chart' && (draft().props?.chartType || 'line') === opt.id"
                              class="px-2.5 py-2 rounded-lg border border-white/10 bg-slate-900/60 hover:bg-slate-800 text-slate-300 font-semibold flex items-center gap-1.5 text-left transition-all">
                        <span>{{ opt.icon }}</span>
                        <span class="truncate text-[11px]">{{ opt.label }}</span>
                      </button>
                    }
                  </div>
                </div>
              }

              <!-- TAB 2: DATA, AXES & COLUMNS -->
              @if (activeTab() === 'data') {
                <div class="space-y-3">
                  <div>
                    <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Display Title</label>
                    <input type="text"
                           [value]="draft().props?.title || ''"
                           (input)="updateProp('title', $any($event.target).value)"
                           placeholder="Widget title..."
                           class="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none" />
                  </div>

                  <div>
                    <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Subtitle (Optional)</label>
                    <input type="text"
                           [value]="draft().props?.subtitle || ''"
                           (input)="updateProp('subtitle', $any($event.target).value)"
                           placeholder="Subtitle or metric description..."
                           class="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none" />
                  </div>

                  <!-- CHART DATA MAPPING -->
                  @if (draft().type === 'chart') {
                    <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">X-Axis / Category / Label</label>
                        <select [value]="currentXKey()"
                                (change)="updateAxisKey('x', $any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none">
                          @for (col of availableColumns(); track col) {
                            <option [value]="col">{{ col }}</option>
                          }
                        </select>
                      </div>

                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Y-Axis / Metric / Value</label>
                        <select [value]="currentYKey()"
                                (change)="updateAxisKey('y', $any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none">
                          @for (col of availableColumns(); track col) {
                            <option [value]="col">{{ col }}</option>
                          }
                        </select>
                      </div>
                    </div>

                    @if (['stacked_bar', 'stacked_area'].includes(draft().props?.chartType)) {
                      <div class="pt-2 border-t border-white/10">
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Stacked Series Columns</label>
                        <div class="flex flex-wrap gap-1.5">
                          @for (col of numericColumns(); track col) {
                            <button (click)="toggleSeriesKey(col)"
                                    [class.bg-indigo-600]="isSeriesSelected(col)"
                                    [class.text-white]="isSeriesSelected(col)"
                                    class="px-2.5 py-1 rounded-lg border border-white/10 bg-slate-900 text-slate-300 text-[11px] font-mono font-semibold">
                              {{ isSeriesSelected(col) ? '✓ ' : '' }}{{ col }}
                            </button>
                          }
                        </div>
                      </div>
                    }

                    @if (['bubble', 'bullet'].includes(draft().props?.chartType)) {
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          {{ draft().props?.chartType === 'bubble' ? 'Bubble Size Column' : 'Target Benchmark Column' }}
                        </label>
                        <select [value]="draft().props?.chartType === 'bubble' ? (draft().props?.sizeKey || currentYKey()) : (draft().props?.targetKey || currentYKey())"
                                (change)="updateProp(draft().props?.chartType === 'bubble' ? 'sizeKey' : 'targetKey', $any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none">
                          @for (col of availableColumns(); track col) {
                            <option [value]="col">{{ col }}</option>
                          }
                        </select>
                      </div>
                    }

                    <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Sort Data</label>
                        <select [value]="draft().props?.sortBy || 'none'"
                                (change)="updateProp('sortBy', $any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none">
                          <option value="none">Default (Query Order)</option>
                          <option value="value_desc">Value: High → Low</option>
                          <option value="value_asc">Value: Low → High</option>
                          <option value="label_asc">Label: A → Z</option>
                          <option value="label_desc">Label: Z → A</option>
                        </select>
                      </div>

                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Max Data Points</label>
                        <select [value]="draft().props?.maxItems || 0"
                                (change)="updateProp('maxItems', +$any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none">
                          <option [value]="0">All Rows</option>
                          <option [value]="5">Top 5</option>
                          <option [value]="10">Top 10</option>
                          <option [value]="15">Top 15</option>
                          <option [value]="25">Top 25</option>
                          <option [value]="50">Top 50</option>
                        </select>
                      </div>
                    </div>
                  }

                  <!-- TABLE COLUMN & SORT CUSTOMIZATION -->
                  @if (draft().type === 'table') {
                    <div class="pt-2 border-t border-white/10 space-y-2">
                      <div class="flex items-center justify-between">
                        <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Columns (Visibility, Order, Rename, Format)</span>
                        <button (click)="resetTableColumns()" class="text-[10px] text-indigo-400 hover:underline">Show All</button>
                      </div>

                      <div class="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                        @for (col of orderedTableColumns(); track col; let idx = $index; let count = $count) {
                          <div class="p-2 rounded-xl border border-white/10 bg-slate-900/70 flex flex-col gap-1.5">
                            <div class="flex items-center justify-between gap-2">
                              <label class="flex items-center gap-2 cursor-pointer min-w-0">
                                <input type="checkbox"
                                       [checked]="isTableColumnVisible(col)"
                                       (change)="toggleTableColumn(col)" />
                                <span class="font-mono font-bold text-white truncate">{{ col }}</span>
                              </label>
                              <div class="flex items-center gap-1 shrink-0">
                                <button (click)="moveTableColumn(col, -1)" [disabled]="idx === 0"
                                        class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-[10px] text-slate-300">↑</button>
                                <button (click)="moveTableColumn(col, 1)" [disabled]="idx === count - 1"
                                        class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-[10px] text-slate-300">↓</button>
                              </div>
                            </div>

                            <div class="grid grid-cols-2 gap-1.5">
                              <input type="text"
                                     [value]="getColumnAlias(col)"
                                     (input)="setColumnAlias(col, $any($event.target).value)"
                                     placeholder="Header alias..."
                                     class="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-[11px] text-slate-200 focus:border-indigo-500 focus:outline-none" />
                              <select [value]="getColumnFormatSetting(col)"
                                      (change)="setColumnFormatSetting(col, $any($event.target).value)"
                                      class="rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-[11px] text-slate-200 focus:border-indigo-500 focus:outline-none">
                                <option value="auto">Auto Format</option>
                                <option value="text">Text</option>
                                <option value="number">Number</option>
                                <option value="currency">Currency ($)</option>
                                <option value="percent">Percent (%)</option>
                                <option value="badge">Status Badge</option>
                              </select>
                            </div>
                          </div>
                        }
                      </div>

                      <div class="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
                        <div>
                          <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Default Sort</label>
                          <select [value]="draft().props?.defaultSortCol || ''"
                                  (change)="updateProp('defaultSortCol', $any($event.target).value || null)"
                                  class="w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-[11px] text-white">
                            <option value="">None</option>
                            @for (col of availableColumns(); track col) {
                              <option [value]="col">{{ col }}</option>
                            }
                          </select>
                        </div>
                        <div>
                          <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Direction</label>
                          <select [value]="draft().props?.defaultSortAsc === false ? 'desc' : 'asc'"
                                  (change)="updateProp('defaultSortAsc', $any($event.target).value === 'asc')"
                                  class="w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-[11px] text-white">
                            <option value="asc">Ascending ▲</option>
                            <option value="desc">Descending ▼</option>
                          </select>
                        </div>
                        <div>
                          <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Page Size</label>
                          <select [value]="draft().props?.pageSize ?? 25"
                                  (change)="updateProp('pageSize', +$any($event.target).value)"
                                  class="w-full rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-[11px] text-white">
                            <option [value]="10">10</option>
                            <option [value]="25">25</option>
                            <option [value]="50">50</option>
                            <option [value]="100">100</option>
                            <option [value]="0">All</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  }

                  <!-- KPI CONFIGURATION -->
                  @if (draft().type === 'kpi') {
                    <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Metric Column</label>
                        <select [value]="draft().props?.valueKey || currentYKey()"
                                (change)="updateProp('valueKey', $any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white">
                          @for (col of availableColumns(); track col) {
                            <option [value]="col">{{ col }}</option>
                          }
                        </select>
                      </div>
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Aggregation</label>
                        <select [value]="draft().props?.aggregation || 'auto'"
                                (change)="updateProp('aggregation', $any($event.target).value)"
                                class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white">
                          <option value="auto">Auto</option>
                          <option value="sum">Sum</option>
                          <option value="avg">Average</option>
                          <option value="count">Row Count</option>
                          <option value="max">Maximum</option>
                          <option value="min">Minimum</option>
                          <option value="first">First Row</option>
                        </select>
                      </div>
                    </div>
                  }
                </div>
              }

              <!-- TAB 3: STYLE, COLORS & DIMENSIONS -->
              @if (activeTab() === 'style') {
                <div class="space-y-4">
                  @if (draft().type === 'chart') {
                    <div>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">Color Theme Palette</span>
                      <div class="grid grid-cols-3 gap-2">
                        @for (t of colorThemeOptions; track t.id) {
                          <button (click)="updateProp('colorTheme', t.id)"
                                  [class.ring-2]="(draft().props?.colorTheme || 'indigo') === t.id"
                                  [class.ring-white]="(draft().props?.colorTheme || 'indigo') === t.id"
                                  class="p-2 rounded-xl border border-white/10 bg-slate-900/80 flex items-center gap-2 hover:bg-slate-800 transition-all">
                            <span class="h-3.5 w-3.5 rounded-full shrink-0" [style.background]="'linear-gradient(135deg, ' + t.c1 + ', ' + t.c2 + ')'"></span>
                            <span class="text-[11px] font-semibold text-slate-200 truncate">{{ t.label }}</span>
                          </button>
                        }
                      </div>
                    </div>

                    <div class="space-y-2 pt-2 border-t border-white/10">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Chart Display Options</span>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Show Legend</span>
                        <input type="checkbox" [checked]="draft().props?.showLegend !== false" (change)="updateProp('showLegend', $any($event.target).checked)" />
                      </label>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Show Gridlines</span>
                        <input type="checkbox" [checked]="draft().props?.showGrid !== false" (change)="updateProp('showGrid', $any($event.target).checked)" />
                      </label>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Show Value Labels</span>
                        <input type="checkbox" [checked]="!!draft().props?.showDataLabels" (change)="updateProp('showDataLabels', $any($event.target).checked)" />
                      </label>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Smooth Curves (Line / Area)</span>
                        <input type="checkbox" [checked]="!!draft().props?.smoothCurve" (change)="updateProp('smoothCurve', $any($event.target).checked)" />
                      </label>
                    </div>
                  }

                  @if (draft().type === 'table') {
                    <div>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">Row Density</span>
                      <div class="grid grid-cols-3 gap-2">
                        @for (d of ['compact', 'comfortable', 'spacious']; track d) {
                          <button (click)="updateProp('density', d)"
                                  [class.bg-indigo-600]="(draft().props?.density || 'comfortable') === d"
                                  [class.text-white]="(draft().props?.density || 'comfortable') === d"
                                  class="py-1.5 rounded-lg border border-white/10 bg-slate-900 text-slate-300 font-semibold capitalize">
                            {{ d }}
                          </button>
                        }
                      </div>
                    </div>

                    <div class="space-y-2 pt-2 border-t border-white/10">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Table Display Options</span>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Striped Rows</span>
                        <input type="checkbox" [checked]="draft().props?.striped !== false" (change)="updateProp('striped', $any($event.target).checked)" />
                      </label>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Show Row Numbers (#)</span>
                        <input type="checkbox" [checked]="!!draft().props?.showRowNumbers" (change)="updateProp('showRowNumbers', $any($event.target).checked)" />
                      </label>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Show Summary Totals Footer (Σ)</span>
                        <input type="checkbox" [checked]="!!draft().props?.showSummary" (change)="updateProp('showSummary', $any($event.target).checked)" />
                      </label>
                      <label class="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-white/5 cursor-pointer">
                        <span class="text-slate-200 font-medium">Show Per-Column Filters</span>
                        <input type="checkbox" [checked]="!!draft().props?.showColumnFilters" (change)="updateProp('showColumnFilters', $any($event.target).checked)" />
                      </label>
                    </div>
                  }

                  @if (draft().type === 'chart' || draft().type === 'kpi') {
                    <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Value Prefix</label>
                        <input type="text"
                               [value]="draft().props?.numberPrefix ?? ''"
                               (input)="updateProp('numberPrefix', $any($event.target).value)"
                               placeholder="e.g. $, €"
                               class="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-white" />
                      </div>
                      <div>
                        <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Value Suffix</label>
                        <input type="text"
                               [value]="draft().props?.numberSuffix ?? ''"
                               (input)="updateProp('numberSuffix', $any($event.target).value)"
                               placeholder="e.g. %, MB, ms"
                               class="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-white" />
                      </div>
                    </div>
                  }

                  <!-- Widget Height & Canvas Width -->
                  <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
                    <div>
                      <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Widget Height</label>
                      <select [value]="draft().props?.widgetHeight || 340"
                              (change)="updateProp('widgetHeight', +$any($event.target).value)"
                              class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white">
                        <option [value]="260">Compact (260px)</option>
                        <option [value]="340">Standard (340px)</option>
                        <option [value]="420">Medium (420px)</option>
                        <option [value]="480">Tall (480px)</option>
                        <option [value]="600">Hero (600px)</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Canvas Width</label>
                      <select [value]="draft().props?.colSpan || 6"
                              (change)="updateProp('colSpan', +$any($event.target).value)"
                              class="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white">
                        <option [value]="3">25% (3 Cols)</option>
                        <option [value]="4">33% (4 Cols)</option>
                        <option [value]="6">50% (6 Cols)</option>
                        <option [value]="8">66% (8 Cols)</option>
                        <option [value]="12">100% (12 Cols)</option>
                      </select>
                    </div>
                  </div>
                </div>
              }

            </div>
          </div>

          <!-- RIGHT PANEL: LIVE INTERACTIVE PREVIEW (7 Cols) -->
          <div class="lg:col-span-7 p-5 flex flex-col min-h-0 bg-[#070b18]/70 overflow-y-auto">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <span class="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Live Preview</span>
              </div>
              <span class="text-[11px] text-slate-500 font-mono">
                {{ (draft().props?.data || []).length }} rows · {{ availableColumns().length }} columns
              </span>
            </div>

            <div class="flex-1 min-h-[320px] flex flex-col">
              @if (draft().type === 'chart') {
                <a2ui-chart [id]="draft().id + '_preview'" [props]="draft().props" [events]="[]" />
              } @else if (draft().type === 'table') {
                <a2ui-table [id]="draft().id + '_preview'" [props]="draft().props" [events]="[]" />
              } @else if (draft().type === 'kpi') {
                <a2ui-kpi [id]="draft().id + '_preview'" [props]="draft().props" [events]="[]" />
              } @else if (draft().type === 'map') {
                <a2ui-map [id]="draft().id + '_preview'" [props]="draft().props" [events]="[]" />
              }
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="px-5 py-3 border-t border-white/10 bg-slate-950/80 flex flex-wrap items-center justify-between gap-3">
          <button (click)="resetDraft()" class="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 border border-white/10">
            ↺ Reset
          </button>
          <div class="flex items-center gap-2">
            <button (click)="close.emit()" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-white">
              Cancel
            </button>
            @if (allowPinToCanvas()) {
              <button (click)="pinToCanvas.emit(draft())"
                      class="px-4 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white shadow-lg">
                📌 Apply & Pin to Canvas
              </button>
            }
            <button (click)="apply.emit(draft())"
                    class="px-5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-xs font-bold text-white shadow-lg">
              ✓ Apply Changes
            </button>
          </div>
        </div>

      </div>
    </div>
  `
})
export class WidgetCustomizerComponent {
  component = input.required<A2UIComponent>();
  allowPinToCanvas = input<boolean>(false);
  isCanvasWidget = input<boolean>(false);

  apply = output<A2UIComponent>();
  pinToCanvas = output<A2UIComponent>();
  close = output<void>();

  activeTab = signal<'type' | 'data' | 'style'>('type');
  draft = signal<A2UIComponent>({ id: 'draft', type: 'chart', props: {} });

  readonly chartOptions = CHART_TYPE_OPTIONS;
  readonly colorThemeOptions = [
    { id: 'indigo', label: 'Indigo', c1: '#6366f1', c2: '#06b6d4' },
    { id: 'emerald', label: 'Emerald', c1: '#10b981', c2: '#14b8a6' },
    { id: 'sunset', label: 'Sunset', c1: '#f59e0b', c2: '#f43f5e' },
    { id: 'purple', label: 'Purple', c1: '#a855f7', c2: '#ec4899' },
    { id: 'ocean', label: 'Ocean', c1: '#0ea5e9', c2: '#3b82f6' },
    { id: 'slate', label: 'Slate', c1: '#cbd5e1', c2: '#64748b' }
  ];

  // Track full ordered list of columns for table column manager (including hidden ones)
  private fullColumnOrder = signal<string[]>([]);

  constructor() {
    effect(() => {
      const comp = this.component();
      if (comp) {
        const cloned: A2UIComponent = JSON.parse(JSON.stringify(comp));
        if (!cloned.props) cloned.props = {};
        this.draft.set(cloned);
        this.syncFullColumnOrder(cloned);
      }
    });
  }

  private syncFullColumnOrder(comp: A2UIComponent): void {
    const all = this.computeAvailableColumns(comp);
    const visible: string[] = Array.isArray(comp.props?.columns) ? comp.props.columns : [];
    const merged: string[] = [];
    for (const c of visible) {
      if (all.includes(c) && !merged.includes(c)) merged.push(c);
    }
    for (const c of all) {
      if (!merged.includes(c)) merged.push(c);
    }
    this.fullColumnOrder.set(merged);
  }

  private computeAvailableColumns(comp: A2UIComponent): string[] {
    const p = comp.props || {};
    const set = new Set<string>();
    if (Array.isArray(p.allColumns)) {
      p.allColumns.forEach((c: string) => c && c !== 'tenant_id' && set.add(c));
    }
    if (Array.isArray(p.data) && p.data.length > 0) {
      Object.keys(p.data[0]).forEach(k => k !== 'tenant_id' && set.add(k));
    }
    if (Array.isArray(p.columns)) {
      p.columns.forEach((c: string) => c && c !== 'tenant_id' && set.add(c));
    }
    return Array.from(set);
  }

  availableColumns = computed<string[]>(() => {
    return this.computeAvailableColumns(this.draft());
  });

  numericColumns = computed<string[]>(() => {
    const p = this.draft().props || {};
    const data: any[] = Array.isArray(p.data) ? p.data : [];
    if (data.length > 0) {
      return this.availableColumns().filter(c => typeof data[0][c] === 'number');
    }
    if (Array.isArray(p.numericColumns)) return p.numericColumns;
    return this.availableColumns();
  });

  categoricalColumns = computed<string[]>(() => {
    const nums = new Set(this.numericColumns());
    return this.availableColumns().filter(c => !nums.has(c) && c !== 'id');
  });

  currentXKey = computed<string>(() => {
    const p = this.draft().props || {};
    const all = this.availableColumns();
    return p.xAxis || p.labelKey || this.categoricalColumns()[0] || all[0] || '';
  });

  currentYKey = computed<string>(() => {
    const p = this.draft().props || {};
    const all = this.availableColumns();
    return p.yAxis || p.valueKey || this.numericColumns()[0] || all.find(c => c !== this.currentXKey()) || all[0] || '';
  });

  orderedTableColumns = computed<string[]>(() => {
    const order = this.fullColumnOrder();
    return order.length > 0 ? order : this.availableColumns();
  });

  resetDraft(): void {
    const cloned: A2UIComponent = JSON.parse(JSON.stringify(this.component()));
    if (!cloned.props) cloned.props = {};
    this.draft.set(cloned);
    this.syncFullColumnOrder(cloned);
  }

  switchToComponentType(newType: 'chart' | 'table' | 'kpi' | 'map', chartType?: string): void {
    const cur = this.draft();
    const nextProps = { ...(cur.props || {}) };
    const xKey = this.currentXKey();
    const yKey = this.currentYKey();

    if (!nextProps.allColumns || nextProps.allColumns.length === 0) {
      nextProps.allColumns = this.availableColumns();
    }

    if (newType === 'chart') {
      nextProps.chartType = chartType || nextProps.chartType || 'bar';
      if (!nextProps.xAxis && xKey) nextProps.xAxis = xKey;
      if (!nextProps.labelKey && xKey) nextProps.labelKey = xKey;
      if (!nextProps.yAxis && yKey) nextProps.yAxis = yKey;
      if (!nextProps.valueKey && yKey) nextProps.valueKey = yKey;
      if (!nextProps.seriesKeys && this.numericColumns().length > 0) {
        nextProps.seriesKeys = this.numericColumns().slice(0, 4);
      }
    } else if (newType === 'table') {
      if (!Array.isArray(nextProps.columns) || nextProps.columns.length === 0) {
        nextProps.columns = this.availableColumns();
      }
    } else if (newType === 'kpi') {
      if (!nextProps.valueKey && yKey) nextProps.valueKey = yKey;
      if (!nextProps.metric && yKey) nextProps.metric = yKey;
    } else if (newType === 'map') {
      if (!nextProps.regionKey && xKey) nextProps.regionKey = xKey;
      if (!nextProps.valueKey && yKey) nextProps.valueKey = yKey;
    }

    const updated: A2UIComponent = { ...cur, type: newType, props: nextProps };
    this.draft.set(updated);
    this.syncFullColumnOrder(updated);
  }

  updateProp(key: string, value: any): void {
    const cur = this.draft();
    this.draft.set({
      ...cur,
      props: {
        ...(cur.props || {}),
        [key]: value
      }
    });
  }

  updateAxisKey(axis: 'x' | 'y', col: string): void {
    const cur = this.draft();
    const nextProps = { ...(cur.props || {}) };
    if (axis === 'x') {
      nextProps.xAxis = col;
      nextProps.labelKey = col;
    } else {
      nextProps.yAxis = col;
      nextProps.valueKey = col;
    }
    this.draft.set({ ...cur, props: nextProps });
  }

  isSeriesSelected(col: string): boolean {
    const series = this.draft().props?.seriesKeys;
    if (Array.isArray(series)) return series.includes(col);
    return this.numericColumns().slice(0, 4).includes(col);
  }

  toggleSeriesKey(col: string): void {
    const cur = this.draft();
    const existing: string[] = Array.isArray(cur.props?.seriesKeys)
      ? [...cur.props.seriesKeys]
      : [...this.numericColumns().slice(0, 4)];
    const idx = existing.indexOf(col);
    if (idx >= 0) {
      if (existing.length > 1) existing.splice(idx, 1);
    } else {
      existing.push(col);
    }
    this.updateProp('seriesKeys', existing);
  }

  // Table Column Manager helpers
  isTableColumnVisible(col: string): boolean {
    const cols = this.draft().props?.columns;
    if (!Array.isArray(cols) || cols.length === 0) return true;
    return cols.includes(col);
  }

  toggleTableColumn(col: string): void {
    const order = this.orderedTableColumns();
    const currentVisible: string[] = Array.isArray(this.draft().props?.columns) && this.draft().props.columns.length > 0
      ? [...this.draft().props.columns]
      : [...order];

    let nextVisible: string[];
    if (currentVisible.includes(col)) {
      if (currentVisible.length <= 1) return; // keep at least 1 visible column
      nextVisible = currentVisible.filter(c => c !== col);
    } else {
      nextVisible = order.filter(c => currentVisible.includes(c) || c === col);
    }
    this.updateProp('columns', nextVisible);
  }

  moveTableColumn(col: string, delta: number): void {
    const order = [...this.orderedTableColumns()];
    const idx = order.indexOf(col);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= order.length) return;
    [order[idx], order[target]] = [order[target], order[idx]];
    this.fullColumnOrder.set(order);

    const visibleSet = new Set(
      Array.isArray(this.draft().props?.columns) && this.draft().props.columns.length > 0
        ? this.draft().props.columns
        : order
    );
    this.updateProp('columns', order.filter(c => visibleSet.has(c)));
  }

  resetTableColumns(): void {
    const all = this.availableColumns();
    this.fullColumnOrder.set(all);
    this.updateProp('columns', all);
  }

  getColumnAlias(col: string): string {
    return this.draft().props?.columnLabels?.[col] || '';
  }

  setColumnAlias(col: string, alias: string): void {
    const labels = { ...(this.draft().props?.columnLabels || {}) };
    if (alias.trim()) labels[col] = alias;
    else delete labels[col];
    this.updateProp('columnLabels', labels);
  }

  getColumnFormatSetting(col: string): TableColumnFormat {
    return this.draft().props?.columnFormats?.[col] || 'auto';
  }

  setColumnFormatSetting(col: string, fmt: string): void {
    const formats = { ...(this.draft().props?.columnFormats || {}) };
    if (fmt && fmt !== 'auto') formats[col] = fmt;
    else delete formats[col];
    this.updateProp('columnFormats', formats);
  }
}

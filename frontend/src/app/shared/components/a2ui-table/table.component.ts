import { Component, input, output, signal, computed, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardService } from '../../../core/services/dashboard.service';
import { A2UIActionService } from '../../../core/services/a2ui-action.service';

export type TableColumnFormat = 'auto' | 'text' | 'number' | 'currency' | 'percent' | 'badge' | 'date';

@Component({
  selector: 'a2ui-table',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div [style.height.px]="props().widgetHeight || null"
         class="rounded-2xl border border-white/10 bg-slate-900/60 p-5 shadow-xl backdrop-blur-md h-full flex flex-col overflow-hidden">
      <!-- Table Header -->
      <div class="mb-3 flex flex-none flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h3 class="text-base font-bold text-white truncate">{{ props().title || 'Data Table' }}</h3>
            <span class="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 border border-cyan-500/20 uppercase tracking-wider shrink-0">
              TABLE
            </span>
          </div>
          @if (props().subtitle) {
            <p class="text-[11px] text-slate-400 mt-0.5 truncate">{{ props().subtitle }}</p>
          }
          <div class="flex items-center gap-2 mt-1 flex-wrap">
            <p class="text-[11px] text-slate-400">
              Showing {{ pagedData().length }} of {{ sortedData().length }} records
              @if (sortedData().length !== (props().data?.length || 0)) {
                <span>(filtered from {{ props().data?.length || 0 }})</span>
              }
            </p>
            @if (activeFilterValue()) {
              <span class="inline-flex items-center gap-1 rounded bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-400 border border-indigo-500/20">
                Filtered: {{ activeFilterValue() }}
                <button (click)="clearLocalFilter()" class="hover:text-white transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3">
                    <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                  </svg>
                </button>
              </span>
            }
          </div>
        </div>

        <!-- Table Search, Column Filter Toggle & Export -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative">
            <input type="text"
                   [value]="searchQuery()"
                   placeholder="Search records..."
                   (input)="setSearchQuery($any($event.target).value)"
                   class="w-44 sm:w-52 rounded-xl border border-white/10 bg-slate-950/50 px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500 focus:outline-none" />
          </div>

          <button (click)="toggleInlineColumnFilters()"
                  [class.bg-indigo-600]="inlineColFiltersVisible()"
                  [class.text-white]="inlineColFiltersVisible()"
                  class="rounded-lg bg-slate-800/60 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-700 hover:text-white border border-white/10 transition-all"
                  title="Toggle per-column filters">
            Filters
          </button>

          @if (showCustomizeButton()) {
            <button (click)="customizeRequested.emit()"
                    class="rounded-lg bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-bold text-indigo-300 hover:bg-indigo-600 hover:text-white border border-indigo-500/30 transition-all"
                    title="Customize table columns, formatting & style">
              ⚙ Customize
            </button>
          }

          <button (click)="exportLocalData()" class="rounded-lg bg-slate-800/60 p-1.5 text-slate-400 hover:bg-slate-700 hover:text-white border border-white/10 transition-all duration-200" title="Export CSV Data">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-3.5 h-3.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Scrollable Table -->
      <div class="flex-1 min-h-0 overflow-auto rounded-xl border border-white/5 bg-slate-950/30">
        <table class="w-full border-collapse text-left text-slate-300" [ngClass]="densityTextClass()">
          <thead class="sticky top-0 z-10">
            <tr class="border-b border-white/10 bg-slate-950/90 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              @if (props().showRowNumbers) {
                <th class="w-10 text-center text-slate-500 border-r border-white/5" [ngClass]="densityHeaderPaddingClass()">#</th>
              }
              @for (col of columns(); track col) {
                <th class="cursor-pointer hover:text-white transition-colors duration-200 select-none"
                    [ngClass]="densityHeaderPaddingClass()"
                    (click)="toggleSort(col)">
                  <div class="flex items-center gap-1.5">
                    <span>{{ getColumnLabel(col) }}</span>
                    @if (effectiveSortCol() === col) {
                      <span class="text-indigo-400 text-xs">{{ effectiveSortAsc() ? '▲' : '▼' }}</span>
                    }
                  </div>
                </th>
              }
            </tr>
            @if (inlineColFiltersVisible()) {
              <tr class="border-b border-white/10 bg-slate-950/80">
                @if (props().showRowNumbers) {
                  <th class="px-2 py-1 text-center">
                    <button (click)="clearColumnFilters()" class="text-[9px] text-rose-400 hover:underline">Reset</button>
                  </th>
                }
                @for (col of columns(); track col) {
                  <th class="px-2 py-1.5">
                    <input type="text"
                           [value]="columnFilters()[col] || ''"
                           (input)="setColumnFilter(col, $any($event.target).value)"
                           placeholder="Filter..."
                           class="w-full min-w-[70px] rounded-md border border-white/10 bg-slate-900 px-2 py-1 text-[10px] font-normal text-slate-200 placeholder-slate-600 focus:border-indigo-500 focus:outline-none" />
                  </th>
                }
              </tr>
            }
          </thead>
          <tbody class="divide-y divide-white/5">
            @for (row of pagedData(); track $index) {
              <tr class="transition-colors duration-150 hover:bg-indigo-500/10"
                  [class.bg-white/[0.02]]="props().striped !== false && $index % 2 === 1">
                @if (props().showRowNumbers) {
                  <td class="text-center text-slate-500 font-mono text-[11px] border-r border-white/5" [ngClass]="densityCellPaddingClass()">
                    {{ pageStartIndex() + $index + 1 }}
                  </td>
                }
                @for (col of columns(); track col) {
                  <td class="whitespace-nowrap text-slate-300" [ngClass]="densityCellPaddingClass()">
                    @let val = row[col];
                    @let fmt = getColumnFormat(col, val);
                    @if (val === null || val === undefined || val === '') {
                      <span class="text-slate-600 italic">—</span>
                    } @else if (fmt === 'badge') {
                      <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase"
                            [ngClass]="isPositiveStatus(val) ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'">
                        {{ val }}
                      </span>
                    } @else if (fmt === 'currency') {
                      <span class="font-bold text-white font-mono">\${{ formatNumber(val) }}</span>
                    } @else if (fmt === 'percent') {
                      <span class="font-semibold text-cyan-300 font-mono">{{ formatNumber(val) }}%</span>
                    } @else if (fmt === 'number') {
                      <span class="font-semibold text-slate-100 font-mono">{{ formatNumber(val) }}</span>
                    } @else {
                      <span>{{ val }}</span>
                    }
                  </td>
                }
              </tr>
            } @empty {
              <tr>
                <td [attr.colspan]="columns().length + (props().showRowNumbers ? 1 : 0)" class="px-6 py-10 text-center text-slate-500 text-xs">
                  No records matching the search query.
                </td>
              </tr>
            }
          </tbody>
          @if (props().showSummary && sortedData().length > 0) {
            <tfoot class="sticky bottom-0 bg-slate-950/95 border-t border-indigo-500/30 text-xs font-bold text-cyan-300">
              <tr>
                @if (props().showRowNumbers) {
                  <td class="text-center text-slate-400 border-r border-white/5" [ngClass]="densityCellPaddingClass()">Σ</td>
                }
                @for (col of columns(); track col; let first = $first) {
                  <td class="whitespace-nowrap font-mono" [ngClass]="densityCellPaddingClass()">
                    @let sumVal = columnTotals()[col];
                    @if (sumVal !== null && sumVal !== undefined) {
                      @if (getColumnFormat(col, sumVal) === 'currency') {
                        \${{ formatNumber(sumVal) }}
                      } @else if (getColumnFormat(col, sumVal) === 'percent') {
                        {{ formatNumber(sumVal / sortedData().length) }}% avg
                      } @else {
                        {{ formatNumber(sumVal) }}
                      }
                    } @else if (first) {
                      <span class="text-slate-400 uppercase text-[10px]">Total ({{ sortedData().length }})</span>
                    } @else {
                      <span class="text-slate-600">—</span>
                    }
                  </td>
                }
              </tr>
            </tfoot>
          }
        </table>
      </div>

      <!-- Pagination Footer -->
      @if (sortedData().length > 0) {
        <div class="mt-2.5 flex flex-none flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div class="flex items-center gap-2">
            <span>Rows:</span>
            <select [value]="effectivePageSize()"
                    (change)="setLocalPageSize(+$any($event.target).value)"
                    class="rounded-lg border border-white/10 bg-slate-950/60 px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none">
              <option [value]="10">10</option>
              <option [value]="25">25</option>
              <option [value]="50">50</option>
              <option [value]="100">100</option>
              <option [value]="0">All</option>
            </select>
            @if (effectivePageSize() > 0 && totalPages() > 1) {
              <span>Page {{ currentPage() + 1 }} of {{ totalPages() }}</span>
            }
          </div>

          @if (effectivePageSize() > 0 && totalPages() > 1) {
            <div class="flex items-center gap-1.5">
              <button (click)="goToPage(currentPage() - 1)"
                      [disabled]="currentPage() === 0"
                      class="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-semibold border border-white/5">
                ← Prev
              </button>
              <button (click)="goToPage(currentPage() + 1)"
                      [disabled]="currentPage() >= totalPages() - 1"
                      class="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-semibold border border-white/5">
                Next →
              </button>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
  `]
})
export class TableComponent {
  id = input<string>('');
  props = input.required<any>();
  events = input<any[]>([]);
  showCustomizeButton = input<boolean>(false);
  customizeRequested = output<void>();

  private dashboardService = inject(DashboardService);
  private actionService = inject(A2UIActionService);

  searchQuery = signal('');
  sortCol = signal<string | null>(null);
  sortAsc = signal(true);
  columnFilters = signal<Record<string, string>>({});
  localShowColFilters = signal<boolean | null>(null);
  localPageSize = signal<number | null>(null);
  currentPage = signal(0);

  constructor() {
    effect(() => {
      // Reset page when underlying data or search changes
      this.props().data;
      this.searchQuery();
      this.columnFilters();
      this.currentPage.set(0);
    });
  }

  inlineColFiltersVisible = computed(() => {
    const local = this.localShowColFilters();
    if (local !== null) return local;
    return !!this.props().showColumnFilters;
  });

  toggleInlineColumnFilters(): void {
    this.localShowColFilters.set(!this.inlineColFiltersVisible());
  }

  setColumnFilter(col: string, val: string): void {
    this.columnFilters.update(f => ({ ...f, [col]: val }));
  }

  clearColumnFilters(): void {
    this.columnFilters.set({});
    this.searchQuery.set('');
  }

  effectivePageSize = computed(() => {
    const local = this.localPageSize();
    if (local !== null) return local;
    const propSize = this.props().pageSize;
    return typeof propSize === 'number' ? propSize : 25;
  });

  setLocalPageSize(size: number): void {
    this.localPageSize.set(size);
    this.currentPage.set(0);
  }

  effectiveSortCol = computed(() => {
    return this.sortCol() ?? this.props().defaultSortCol ?? null;
  });

  effectiveSortAsc = computed(() => {
    if (this.sortCol() !== null) return this.sortAsc();
    return this.props().defaultSortAsc !== undefined ? !!this.props().defaultSortAsc : true;
  });

  activeFilterValue = computed(() => {
    return this.dashboardService.localFilters()[this.id()];
  });

  clearLocalFilter(): void {
    this.dashboardService.localFilters.update(filters => {
      const copy = { ...filters };
      delete copy[this.id()];
      return copy;
    });
  }

  exportLocalData(): void {
    const data = this.sortedData();
    this.actionService.handleAction({
      type: 'EXPORT_DATA',
      target: '',
      parameter: JSON.stringify(data)
    });
  }

  columns = computed<string[]>(() => {
    const rawData = this.props().data || [];
    const rawCols = this.props().columns;
    if (Array.isArray(rawCols) && rawCols.length > 0) return rawCols;
    if (rawData.length > 0) {
      return Object.keys(rawData[0]).filter(c => c !== 'tenant_id');
    }
    return [];
  });

  filteredData = computed(() => {
    let data = this.props().data || [];

    const filterVal = this.activeFilterValue();
    if (filterVal) {
      data = data.filter((row: any) =>
        Object.values(row).some(val =>
          String(val).toLowerCase() === filterVal.toLowerCase()
        )
      );
    }

    const colFilters = this.columnFilters();
    for (const [col, fVal] of Object.entries(colFilters)) {
      const f = fVal.trim().toLowerCase();
      if (f) {
        data = data.filter((row: any) =>
          String(row[col] ?? '').toLowerCase().includes(f)
        );
      }
    }

    const query = this.searchQuery().toLowerCase().trim();
    if (!query) return data;

    return data.filter((row: any) =>
      Object.values(row).some(val =>
        String(val ?? '').toLowerCase().includes(query)
      )
    );
  });

  sortedData = computed(() => {
    const data = [...this.filteredData()];
    const col = this.effectiveSortCol();
    if (!col) return data;

    const asc = this.effectiveSortAsc();
    return data.sort((a, b) => {
      const valA = a[col];
      const valB = b[col];
      if (valA == null && valB == null) return 0;
      if (valA == null) return asc ? -1 : 1;
      if (valB == null) return asc ? 1 : -1;

      if (typeof valA === 'number' && typeof valB === 'number') {
        return asc ? valA - valB : valB - valA;
      }

      const strA = String(valA).toLowerCase();
      const strB = String(valB).toLowerCase();
      if (strA < strB) return asc ? -1 : 1;
      if (strA > strB) return asc ? 1 : -1;
      return 0;
    });
  });

  totalPages = computed(() => {
    const size = this.effectivePageSize();
    if (!size || size <= 0) return 1;
    return Math.max(1, Math.ceil(this.sortedData().length / size));
  });

  pageStartIndex = computed(() => {
    const size = this.effectivePageSize();
    if (!size || size <= 0) return 0;
    return this.currentPage() * size;
  });

  pagedData = computed(() => {
    const all = this.sortedData();
    const size = this.effectivePageSize();
    if (!size || size <= 0) return all;
    const start = this.currentPage() * size;
    return all.slice(start, start + size);
  });

  columnTotals = computed<Record<string, number | null>>(() => {
    const rows = this.sortedData();
    const totals: Record<string, number | null> = {};
    if (rows.length === 0) return totals;

    for (const col of this.columns()) {
      let hasNum = false;
      let sum = 0;
      for (const r of rows) {
        const v = r[col];
        if (typeof v === 'number' && Number.isFinite(v)) {
          hasNum = true;
          sum += v;
        }
      }
      totals[col] = hasNum ? sum : null;
    }
    return totals;
  });

  goToPage(p: number): void {
    const max = this.totalPages() - 1;
    this.currentPage.set(Math.max(0, Math.min(max, p)));
  }

  setSearchQuery(q: string): void {
    this.searchQuery.set(q);
  }

  toggleSort(col: string): void {
    if (this.effectiveSortCol() === col) {
      this.sortCol.set(col);
      this.sortAsc.set(!this.effectiveSortAsc());
    } else {
      this.sortCol.set(col);
      this.sortAsc.set(true);
    }
  }

  getColumnLabel(col: string): string {
    const customLabels = this.props().columnLabels;
    if (customLabels && customLabels[col]) {
      return customLabels[col];
    }
    return this.formatHeader(col);
  }

  getColumnFormat(col: string, val: any): TableColumnFormat {
    const customFormats = this.props().columnFormats;
    if (customFormats && customFormats[col] && customFormats[col] !== 'auto') {
      return customFormats[col];
    }
    const lower = col.toLowerCase();
    if (lower === 'status') return 'badge';
    if (lower === 'recharge_amount' || lower === 'amount' || lower === 'revenue' || lower === 'total_revenue' || lower === 'price' || lower === 'cost') {
      return 'currency';
    }
    if (typeof val === 'number') return 'number';
    return 'text';
  }

  isPositiveStatus(val: any): boolean {
    const s = String(val).toLowerCase();
    return s === 'active' || s === 'healthy' || s === 'optimal' || s === 'good' || s === 'success' || s === 'normal';
  }

  densityTextClass(): string {
    const d = this.props().density || 'comfortable';
    if (d === 'compact') return 'text-xs';
    if (d === 'spacious') return 'text-sm';
    return 'text-xs sm:text-sm';
  }

  densityHeaderPaddingClass(): string {
    const d = this.props().density || 'comfortable';
    if (d === 'compact') return 'px-3 py-2';
    if (d === 'spacious') return 'px-6 py-4';
    return 'px-4 py-3';
  }

  densityCellPaddingClass(): string {
    const d = this.props().density || 'comfortable';
    if (d === 'compact') return 'px-3 py-1.5';
    if (d === 'spacious') return 'px-6 py-4';
    return 'px-4 py-2.5';
  }

  formatHeader(col: string): string {
    return col.replace(/_/g, ' ').toUpperCase();
  }

  formatNumber(val: any): string {
    const num = typeof val === 'number' ? val : Number(val);
    if (Number.isFinite(num)) {
      return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
    }
    return String(val);
  }
}

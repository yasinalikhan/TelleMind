import { Component, input, output, computed, signal, inject, ViewChild, ElementRef, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { A2UIActionService } from '../../../core/services/a2ui-action.service';
import { DashboardService } from '../../../core/services/dashboard.service';

const COLOR_THEMES: Record<string, { primary: string; secondary: string; palette: string[] }> = {
  indigo: {
    primary: '#6366f1',
    secondary: '#06b6d4',
    palette: ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#3b82f6']
  },
  emerald: {
    primary: '#10b981',
    secondary: '#14b8a6',
    palette: ['#10b981', '#14b8a6', '#06b6d4', '#22c55e', '#84cc16', '#0ea5e9', '#6366f1']
  },
  sunset: {
    primary: '#f59e0b',
    secondary: '#f43f5e',
    palette: ['#f59e0b', '#f43f5e', '#fb923c', '#ec4899', '#eab308', '#ef4444', '#a855f7']
  },
  purple: {
    primary: '#a855f7',
    secondary: '#ec4899',
    palette: ['#a855f7', '#ec4899', '#6366f1', '#d946ef', '#8b5cf6', '#06b6d4', '#f43f5e']
  },
  ocean: {
    primary: '#0ea5e9',
    secondary: '#3b82f6',
    palette: ['#0ea5e9', '#3b82f6', '#06b6d4', '#6366f1', '#2dd4bf', '#38bdf8', '#818cf8']
  },
  slate: {
    primary: '#94a3b8',
    secondary: '#cbd5e1',
    palette: ['#cbd5e1', '#94a3b8', '#64748b', '#475569', '#38bdf8', '#818cf8', '#2dd4bf']
  }
};

@Component({
  selector: 'a2ui-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div [style.height.px]="props().widgetHeight ? containerHeightPx() : null"
         [style.min-height.px]="containerHeightPx()"
         class="rounded-2xl border border-white/10 bg-slate-900/70 p-5 shadow-xl backdrop-blur-md flex flex-col justify-between h-full overflow-hidden transition-all duration-200 hover:border-white/20">
      <!-- Title & Header -->
      <div class="mb-3 flex flex-none items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h3 class="text-base font-bold text-white tracking-tight truncate">{{ props().title || 'Analytics Chart' }}</h3>
            <span class="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[9px] font-bold text-indigo-400 border border-indigo-500/20 uppercase tracking-wider shrink-0">
              {{ chartTypeLabel() }}
            </span>
          </div>
          <div class="flex items-center gap-2 mt-0.5 flex-wrap">
            <p class="text-[11px] text-slate-400 font-medium truncate">{{ props().subtitle || 'Telecom BI Intelligence Visualizer' }}</p>
            @if (activeFilterValue()) {
              <span class="inline-flex items-center gap-1 rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-300 border border-indigo-500/30">
                Filtered: {{ activeFilterValue() }}
                <button (click)="clearLocalFilter()" class="hover:text-white transition-colors" title="Clear filter">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3">
                    <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                  </svg>
                </button>
              </span>
            }
          </div>
        </div>

        <!-- Action Buttons -->
        <div class="flex items-center gap-1.5 text-xs shrink-0">
          @if (showCustomizeButton()) {
            <button (click)="customizeRequested.emit()"
                    class="flex items-center gap-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-600 text-indigo-300 hover:text-white px-2.5 py-1 text-[10px] font-bold border border-indigo-500/30 transition-all cursor-pointer"
                    title="Customize chart type, axes, colors & style">
              <span>⚙</span><span>Customize</span>
            </button>
          }

          <!-- Canvas Turbo Mode Toggle -->
          <button (click)="toggleTurboMode()"
                  [class]="isCanvasMode() ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.25)]' : 'bg-slate-800/60 text-slate-400 border-white/5 hover:text-white'"
                  class="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold border transition-all cursor-pointer"
                  [title]="isCanvasMode() ? 'Hardware-accelerated 60 FPS HTML5 Canvas active' : 'Click to enable Turbo Canvas rendering'">
            <span class="text-cyan-400">⚡</span>
            <span>{{ isCanvasMode() ? 'Turbo' : 'SVG' }}</span>
          </button>

          <button (click)="exportLocalData()" class="rounded-lg bg-slate-800/60 p-1.5 text-slate-400 hover:bg-slate-700 hover:text-white transition-all border border-white/5" title="Export CSV Data">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-3.5 h-3.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Chart Viewport Area -->
      <div [style.min-height.px]="props().widgetHeight ? null : viewportHeightPx()" class="relative flex-1 min-h-0 flex items-center justify-center w-full select-none overflow-hidden">
        @if (isCanvasMode()) {
          <div class="relative w-full h-full min-h-[120px] flex items-center justify-center">
            <canvas #turboCanvas
                    class="w-full h-full block cursor-crosshair rounded-lg"
                    (mousemove)="onCanvasMouseMove($event)"
                    (mouseleave)="clearTooltip()"
                    (click)="onCanvasClick($event)"></canvas>
          </div>
        } @else {
        <!-- 1. LINE CHART -->
        @if (chartType() === 'line') {
          <svg viewBox="0 0 500 240" class="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="lineGrad_{{ id() }}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" [attr.stop-color]="theme().primary" stop-opacity="0.35"/>
                <stop offset="100%" [attr.stop-color]="theme().primary" stop-opacity="0.0"/>
              </linearGradient>
            </defs>
            @if (showGrid()) {
              <line x1="40" y1="20" x2="480" y2="20" stroke="rgba(255,255,255,0.06)" />
              <line x1="40" y1="75" x2="480" y2="75" stroke="rgba(255,255,255,0.06)" />
              <line x1="40" y1="130" x2="480" y2="130" stroke="rgba(255,255,255,0.06)" />
            }
            <line x1="40" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />

            <text x="32" y="24" text-anchor="end" class="fill-slate-500 text-[10px] font-mono">{{ formatValue(lineMaxVal()) }}</text>
            <text x="32" y="134" text-anchor="end" class="fill-slate-500 text-[10px] font-mono">{{ formatValue(lineMidVal()) }}</text>
            <text x="32" y="194" text-anchor="end" class="fill-slate-500 text-[10px] font-mono">{{ formatValue(lineMinVal()) }}</text>

            @if (linePoints().length > 0) {
              <path [attr.d]="lineAreaPath()" [attr.fill]="'url(#lineGrad_' + id() + ')'" />
              <path [attr.d]="linePath()" fill="none" [attr.stroke]="theme().primary" stroke-width="3" stroke-linecap="round" />
              @for (pt of linePoints(); track $index) {
                <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="4"
                        [attr.fill]="theme().secondary"
                        class="stroke-slate-900 stroke-2 cursor-pointer transition-all duration-200 hover:r-6 hover:fill-white"
                        (mouseenter)="setTooltip(pt.label, formatValue(pt.value), pt.x, pt.y)"
                        (mouseleave)="clearTooltip()" />
                @if (showDataLabels() && ($index % (linePoints().length > 10 ? 2 : 1) === 0)) {
                  <text [attr.x]="pt.x" [attr.y]="pt.y - 9" text-anchor="middle" class="fill-slate-200 text-[8.5px] font-mono font-bold">{{ formatValue(pt.value) }}</text>
                }
              }
            }
            @for (pt of linePoints(); track $index) {
              @if ($index % (linePoints().length > 8 ? Math.ceil(linePoints().length / 7) : 1) === 0) {
                <text [attr.x]="pt.x" y="215" text-anchor="middle" class="fill-slate-400 text-[9px]">{{ pt.labelShort }}</text>
              }
            }
          </svg>
        }

        <!-- 2. VERTICAL BAR CHART (COLUMN) -->
        @if (chartType() === 'bar' || chartType() === 'column') {
          <svg viewBox="0 0 500 240" class="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="barGrad_{{ id() }}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" [attr.stop-color]="theme().secondary"/>
                <stop offset="100%" [attr.stop-color]="theme().primary"/>
              </linearGradient>
            </defs>
            @if (showGrid()) {
              <line x1="40" y1="20" x2="480" y2="20" stroke="rgba(255,255,255,0.06)" />
              <line x1="40" y1="105" x2="480" y2="105" stroke="rgba(255,255,255,0.06)" />
            }
            <line x1="40" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            <text x="34" y="24" text-anchor="end" class="fill-slate-500 text-[9px] font-mono">{{ formatValue(barMaxVal()) }}</text>
            <text x="34" y="109" text-anchor="end" class="fill-slate-500 text-[9px] font-mono">{{ formatValue(barMaxVal() / 2) }}</text>
            <text x="34" y="193" text-anchor="end" class="fill-slate-500 text-[9px] font-mono">0</text>
            @for (bar of barData(); track $index) {
              <rect [attr.x]="bar.x" [attr.y]="bar.y" [attr.width]="bar.width" [attr.height]="bar.height"
                    rx="4" ry="4"
                    class="cursor-pointer transition-all duration-300 hover:brightness-125"
                    [attr.fill]="'url(#barGrad_' + id() + ')'"
                    (click)="triggerClick(bar.label)"
                    (mouseenter)="setTooltip(bar.label, formatValue(bar.value), bar.x + bar.width/2, bar.y)"
                    (mouseleave)="clearTooltip()" />
              @if (showDataLabels()) {
                <text [attr.x]="bar.x + bar.width/2" [attr.y]="Math.max(12, bar.y - 5)" text-anchor="middle" class="fill-slate-200 text-[8.5px] font-mono font-bold">{{ formatValue(bar.value) }}</text>
              }
              <text [attr.x]="bar.x + bar.width/2" y="212" text-anchor="middle" class="fill-slate-400 text-[9.5px]">{{ bar.labelShort }}</text>
            }
          </svg>
        }

        <!-- 3. HORIZONTAL BAR CHART (LEADERBOARD / RANKING) -->
        @if (chartType() === 'horizontal_bar') {
          <div class="w-full max-h-full overflow-y-auto flex flex-col gap-2.5 px-2">
            @for (item of horizontalBarData(); track $index) {
              <div class="flex items-center gap-3 group cursor-pointer" (click)="triggerClick(item.label)"
                   (mouseenter)="setTooltip(item.label, item.formattedValue, 200, 100)" (mouseleave)="clearTooltip()">
                <div class="w-28 text-right text-xs font-semibold text-slate-300 truncate">{{ item.label }}</div>
                <div class="flex-1 bg-slate-950/60 rounded-full h-4 overflow-hidden border border-white/5 relative p-0.5">
                  <div class="h-full rounded-full transition-all duration-700"
                       [style.background]="'linear-gradient(to right, ' + theme().primary + ', ' + theme().secondary + ')'"
                       [style.width.%]="item.pct"></div>
                </div>
                <div class="w-20 text-left text-xs font-bold text-cyan-300 font-mono truncate">{{ item.formattedValue }}</div>
              </div>
            }
          </div>
        }

        <!-- 4. STACKED BAR CHART -->
        @if (chartType() === 'stacked_bar') {
          <div class="w-full h-full flex flex-col items-center justify-center">
            <svg viewBox="0 0 500 215" class="w-full flex-1 overflow-visible">
              <line x1="40" y1="180" x2="480" y2="180" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
              @for (st of stackedBarData(); track $index) {
                @for (seg of st.segments; track seg.key) {
                  <rect [attr.x]="st.x" [attr.y]="seg.y" [attr.width]="st.width" [attr.height]="seg.height"
                        [attr.fill]="seg.color"
                        class="cursor-pointer transition-all hover:opacity-80"
                        (mouseenter)="setTooltip(st.label + ' · ' + seg.key, formatValue(seg.value), st.x + st.width/2, seg.y)"
                        (mouseleave)="clearTooltip()" />
                }
                <text [attr.x]="st.x + st.width/2" y="200" text-anchor="middle" class="fill-slate-400 text-[9.5px]">{{ st.labelShort }}</text>
              }
            </svg>
            @if (showLegend()) {
              <div class="flex flex-wrap items-center justify-center gap-4 mt-1 text-xs">
                @for (leg of stackedLegend(); track leg.key) {
                  <div class="flex items-center gap-1.5">
                    <span class="h-2.5 w-2.5 rounded" [style.background-color]="leg.color"></span>
                    <span class="text-slate-300 text-[11px]">{{ leg.label }}</span>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- 5. PIE / DONUT CHART -->
        @if (chartType() === 'pie' || chartType() === 'donut') {
          <div class="flex items-center gap-6 w-full h-full max-h-full justify-center">
            <svg viewBox="0 0 200 200" class="w-44 h-44 max-h-full max-w-full overflow-visible flex-shrink-0">
              @for (slice of pieSlices(); track $index) {
                <path [attr.d]="slice.path" [attr.fill]="slice.color"
                      class="cursor-pointer transition-all duration-300 hover:scale-105 origin-[100px_100px]"
                      (click)="triggerClick(slice.label)"
                      (mouseenter)="setTooltip(slice.label, formatValue(slice.value) + ' (' + slice.percentage + '%)', 100, 100)"
                      (mouseleave)="clearTooltip()" />
              }
              @if (chartType() === 'donut') {
                <circle cx="100" cy="100" r="50" class="fill-[#0d1228]" />
                <text x="100" y="93" text-anchor="middle" class="fill-slate-500 text-[9px] font-bold tracking-wider">TOTAL</text>
                <text x="100" y="115" text-anchor="middle" class="fill-white text-base font-black">{{ totalPieValue() }}</text>
              }
            </svg>
            @if (showLegend()) {
              <div class="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
                @for (slice of pieSlices(); track $index) {
                  <div class="flex items-center gap-2 text-xs text-slate-300 cursor-pointer hover:text-white" (click)="triggerClick(slice.label)">
                    <span class="h-2.5 w-2.5 rounded-full flex-shrink-0" [style.background-color]="slice.color"></span>
                    <span class="font-medium truncate max-w-[105px]">{{ slice.label }}</span>
                    <span class="text-slate-400 font-mono ml-auto">{{ slice.percentage }}%</span>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- 6. AREA CHART -->
        @if (chartType() === 'area') {
          <svg viewBox="0 0 500 240" class="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="areaGrad_{{ id() }}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" [attr.stop-color]="theme().primary" stop-opacity="0.45"/>
                <stop offset="100%" [attr.stop-color]="theme().primary" stop-opacity="0.0"/>
              </linearGradient>
            </defs>
            @if (showGrid()) {
              <line x1="40" y1="20" x2="480" y2="20" stroke="rgba(255,255,255,0.06)" />
              <line x1="40" y1="105" x2="480" y2="105" stroke="rgba(255,255,255,0.06)" />
            }
            <line x1="40" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            <text x="32" y="24" text-anchor="end" class="fill-slate-500 text-[10px] font-mono">{{ formatValue(lineMaxVal()) }}</text>
            <text x="32" y="109" text-anchor="end" class="fill-slate-500 text-[10px] font-mono">{{ formatValue(lineMidVal()) }}</text>
            <text x="32" y="194" text-anchor="end" class="fill-slate-500 text-[10px] font-mono">0</text>
            <path [attr.d]="lineAreaPath()" [attr.fill]="'url(#areaGrad_' + id() + ')'" />
            <path [attr.d]="linePath()" fill="none" [attr.stroke]="theme().primary" stroke-width="2.5" />
            @for (pt of linePoints(); track $index) {
              <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="4" [attr.fill]="theme().secondary" class="stroke-slate-900 stroke-2 cursor-pointer hover:r-6 hover:fill-white"
                      (mouseenter)="setTooltip(pt.label, formatValue(pt.value), pt.x, pt.y)" (mouseleave)="clearTooltip()" />
              @if ($index % (linePoints().length > 8 ? Math.ceil(linePoints().length / 7) : 1) === 0) {
                <text [attr.x]="pt.x" y="215" text-anchor="middle" class="fill-slate-400 text-[9px]">{{ pt.labelShort }}</text>
              }
            }
          </svg>
        }

        <!-- 7. STACKED AREA CHART -->
        @if (chartType() === 'stacked_area') {
          <div class="w-full h-full flex flex-col">
            <svg viewBox="0 0 500 220" class="w-full flex-1 overflow-visible">
              <line x1="40" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
              @for (layer of stackedAreaLayers(); track layer.key) {
                <path [attr.d]="layer.areaPath" [attr.fill]="layer.color" fill-opacity="0.35" [attr.stroke]="layer.color" stroke-width="2" />
              }
              @for (lbl of stackedAreaXLabels(); track $index) {
                <text [attr.x]="lbl.x" y="210" text-anchor="middle" class="fill-slate-400 text-[9px]">{{ lbl.label }}</text>
              }
            </svg>
            @if (showLegend()) {
              <div class="flex flex-wrap items-center justify-center gap-4 text-xs">
                @for (layer of stackedAreaLayers(); track layer.key) {
                  <div class="flex items-center gap-1.5">
                    <span class="h-2.5 w-2.5 rounded" [style.background-color]="layer.color"></span>
                    <span class="text-slate-300 text-[11px]">{{ layer.label }}</span>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- 8. SCATTER PLOT -->
        @if (chartType() === 'scatter') {
          <svg viewBox="0 0 500 240" class="w-full h-full overflow-visible">
            @if (showGrid()) {
              <line x1="40" y1="20" x2="480" y2="20" stroke="rgba(255,255,255,0.06)" />
              <line x1="40" y1="105" x2="480" y2="105" stroke="rgba(255,255,255,0.06)" />
            }
            <line x1="40" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            <line x1="40" y1="20" x2="40" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            <text x="34" y="24" text-anchor="end" class="fill-slate-500 text-[9px] font-mono">{{ formatValue(scatterMeta().yMax) }}</text>
            <text x="34" y="193" text-anchor="end" class="fill-slate-500 text-[9px] font-mono">{{ formatValue(scatterMeta().yMin) }}</text>
            <text x="45" y="210" text-anchor="start" class="fill-slate-500 text-[9px] font-mono">{{ formatValue(scatterMeta().xMin) }}</text>
            <text x="475" y="210" text-anchor="end" class="fill-slate-500 text-[9px] font-mono">{{ formatValue(scatterMeta().xMax) }}</text>
            @for (pt of scatterPoints(); track $index) {
              <circle [attr.cx]="pt.x" [attr.cy]="pt.y" [attr.r]="pt.r"
                      [attr.fill]="theme().secondary" fill-opacity="0.8" [attr.stroke]="theme().primary" stroke-width="1.5"
                      class="cursor-pointer transition-all hover:r-8"
                      (mouseenter)="setTooltip(pt.label, pt.tooltipValue, pt.x, pt.y)"
                      (mouseleave)="clearTooltip()" />
            }
          </svg>
        }

        <!-- 9. BUBBLE CHART (3-METRIC VISUALIZATION) -->
        @if (chartType() === 'bubble') {
          <svg viewBox="0 0 500 240" class="w-full h-full overflow-visible">
            <line x1="40" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            <line x1="40" y1="20" x2="40" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            @for (b of bubbleData(); track $index) {
              <circle [attr.cx]="b.x" [attr.cy]="b.y" [attr.r]="b.radius"
                      [attr.fill]="b.color" fill-opacity="0.65" stroke="#ffffff" stroke-width="1.5"
                      class="cursor-pointer transition-all hover:fill-opacity-90"
                      (mouseenter)="setTooltip(b.label, b.tooltip, b.x, b.y)"
                      (mouseleave)="clearTooltip()" />
              <text [attr.x]="b.x" [attr.y]="b.y + 3" text-anchor="middle" class="fill-white text-[9px] font-bold pointer-events-none">{{ b.labelShort }}</text>
            }
          </svg>
        }

        <!-- 10. HEATMAP MATRIX -->
        @if (chartType() === 'heatmap') {
          <div class="flex flex-col w-full max-h-full overflow-auto items-center p-1">
            <div class="grid gap-1 border border-white/5 p-2 rounded-xl bg-slate-950/40 w-full"
                 [style.grid-template-columns]="'90px repeat(' + heatmapCols().length + ', minmax(0, 1fr))'">
              <div class="text-[9px] font-bold text-slate-500 uppercase py-1"></div>
              @for (col of heatmapCols(); track $index) {
                <div class="text-center text-[9px] font-bold text-slate-400 uppercase py-1 truncate" [title]="col">{{ col }}</div>
              }
              @for (row of heatmapRows(); track $index) {
                <div class="text-right pr-2 text-[10px] font-semibold text-slate-300 flex items-center justify-end truncate" [title]="row">{{ row }}</div>
                @for (col of heatmapCols(); track col) {
                  @let cell = getHeatmapCell(row, col);
                  <div class="h-9 rounded flex flex-col items-center justify-center text-[10px] font-medium text-white transition-all hover:scale-105 cursor-pointer"
                       [style.background-color]="cell.color"
                       (mouseenter)="setTooltip(row + ' / ' + col, formatValue(cell.value), 250, 100)"
                       (mouseleave)="clearTooltip()">
                    <span class="text-[9px] opacity-90 font-mono">{{ cell.valueShort }}</span>
                  </div>
                }
              }
            </div>
          </div>
        }

        <!-- 11. GAUGE / SPEEDOMETER -->
        @if (chartType() === 'gauge') {
          <div class="flex flex-col items-center justify-center w-full py-2">
            <svg viewBox="0 0 200 120" class="w-56 h-32 overflow-visible">
              <defs>
                <linearGradient id="gaugeGrad_{{ id() }}" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" [attr.stop-color]="theme().palette[2]"/>
                  <stop offset="60%" [attr.stop-color]="theme().primary"/>
                  <stop offset="100%" [attr.stop-color]="theme().secondary"/>
                </linearGradient>
              </defs>
              <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="rgba(255, 255, 255, 0.08)" stroke-width="16" stroke-linecap="round" />
              <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" [attr.stroke]="'url(#gaugeGrad_' + id() + ')'"
                    stroke-width="16" stroke-linecap="round" [attr.stroke-dasharray]="251.3" [attr.stroke-dashoffset]="gaugeOffset()"
                    class="transition-all duration-1000 ease-out" />
              <text x="100" y="90" text-anchor="middle" class="fill-white text-3xl font-black tracking-tight">{{ gaugeValue() }}{{ props().numberSuffix ?? '%' }}</text>
            </svg>
            <p class="text-xs text-slate-400 font-semibold mt-1 uppercase tracking-widest">{{ props().title || 'SLA Target Completion' }}</p>
          </div>
        }

        <!-- 12. RADAR / SPIDER CHART -->
        @if (chartType() === 'radar' || chartType() === 'spider') {
          <div class="flex items-center justify-center w-full h-full max-h-full">
            <svg viewBox="0 0 240 240" class="w-52 h-52 max-h-full max-w-full overflow-visible">
              @for (level of [0.25, 0.5, 0.75, 1.0]; track level) {
                <polygon [attr.points]="getRadarPolygonPoints(level)" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1" />
              }
              @for (axis of radarAxes(); track axis.label) {
                <line x1="120" y1="120" [attr.x2]="axis.x" [attr.y2]="axis.y" stroke="rgba(255,255,255,0.12)" />
                <text [attr.x]="axis.labelX" [attr.y]="axis.labelY" text-anchor="middle" class="fill-slate-400 text-[8.5px] font-semibold">{{ axis.labelShort }}</text>
              }
              <polygon [attr.points]="radarDataPolygon()" [attr.fill]="theme().primary" fill-opacity="0.35" [attr.stroke]="theme().primary" stroke-width="2" />
              @for (axis of radarAxes(); track axis.label) {
                <circle [attr.cx]="axis.dataX" [attr.cy]="axis.dataY" r="4" [attr.fill]="theme().secondary" class="stroke-slate-900 stroke-1.5 cursor-pointer hover:r-6"
                        (mouseenter)="setTooltip(axis.label, formatValue(axis.value), axis.dataX, axis.dataY)" (mouseleave)="clearTooltip()" />
              }
            </svg>
          </div>
        }

        <!-- 13. TREEMAP -->
        @if (chartType() === 'treemap') {
          <div class="w-full h-full min-h-[150px] max-h-64 grid grid-cols-6 grid-rows-3 gap-1.5 p-1">
            @for (item of treemapData(); track item.label) {
              <div [class]="item.spanClass" [style.background-color]="item.color"
                   class="rounded-xl p-2.5 flex flex-col justify-between cursor-pointer transition-all hover:brightness-110 hover:shadow-lg border border-white/10"
                   (click)="triggerClick(item.label)"
                   (mouseenter)="setTooltip(item.label, item.formattedValue + ' (' + item.share + '%)', 200, 100)"
                   (mouseleave)="clearTooltip()">
                <p class="text-xs font-bold text-white truncate drop-shadow">{{ item.label }}</p>
                <p class="text-xs font-black text-white/90 font-mono">{{ item.formattedValue }}</p>
              </div>
            }
          </div>
        }

        <!-- 14. FUNNEL CHART -->
        @if (chartType() === 'funnel') {
          <div class="w-full max-h-full overflow-y-auto flex flex-col items-center gap-1.5 px-4 py-2">
            @for (stage of funnelData(); track stage.label) {
              <div class="h-8 rounded-lg flex items-center justify-between px-3 cursor-pointer transition-all hover:brightness-125 border border-white/10"
                   [style.width.%]="stage.widthPct" [style.background-color]="stage.color"
                   (click)="triggerClick(stage.label)"
                   (mouseenter)="setTooltip(stage.label, stage.count + ' (' + stage.pct + '%)', 250, 100)"
                   (mouseleave)="clearTooltip()">
                <span class="text-xs font-bold text-white truncate">{{ stage.label }}</span>
                <span class="text-xs font-black text-white/90 font-mono">{{ stage.count }}</span>
              </div>
            }
          </div>
        }

        <!-- 15. WATERFALL CHART -->
        @if (chartType() === 'waterfall') {
          <svg viewBox="0 0 500 220" class="w-full h-full overflow-visible">
            <line x1="30" y1="180" x2="480" y2="180" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            @for (bar of waterfallData(); track bar.label) {
              <rect [attr.x]="bar.x" [attr.y]="bar.y" [attr.width]="bar.width" [attr.height]="bar.height"
                    [attr.fill]="bar.color" rx="3" ry="3"
                    class="cursor-pointer transition-all hover:brightness-125"
                    (mouseenter)="setTooltip(bar.label, bar.amount + ' (Cum: ' + bar.runningTotal + ')', bar.x + bar.width/2, bar.y)"
                    (mouseleave)="clearTooltip()" />
              <text [attr.x]="bar.x + bar.width/2" y="198" text-anchor="middle" class="fill-slate-400 text-[9px]">{{ bar.labelShort }}</text>
            }
          </svg>
        }

        <!-- 16. BOX PLOT (WHISKER PLOT) -->
        @if (chartType() === 'boxplot') {
          <svg viewBox="0 0 500 220" class="w-full h-full overflow-visible">
            <line x1="30" y1="180" x2="480" y2="180" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            @for (bp of boxplotData(); track bp.group) {
              <line [attr.x1]="bp.x + bp.width/2" [attr.y1]="bp.minY" [attr.x2]="bp.x + bp.width/2" [attr.y2]="bp.maxY" stroke="#94a3b8" stroke-width="1.5" />
              <line [attr.x1]="bp.x" [attr.y1]="bp.minY" [attr.x2]="bp.x + bp.width" [attr.y2]="bp.minY" stroke="#94a3b8" stroke-width="1.5" />
              <line [attr.x1]="bp.x" [attr.y1]="bp.maxY" [attr.x2]="bp.x + bp.width" [attr.y2]="bp.maxY" stroke="#94a3b8" stroke-width="1.5" />
              <rect [attr.x]="bp.x" [attr.y]="bp.q3Y" [attr.width]="bp.width" [attr.height]="bp.q1Y - bp.q3Y"
                    [attr.fill]="theme().primary" fill-opacity="0.3" [attr.stroke]="theme().primary" stroke-width="2" rx="4"
                    class="cursor-pointer hover:fill-opacity-50"
                    (mouseenter)="setTooltip(bp.group, 'Min: ' + bp.min + ' | Med: ' + bp.median + ' | Max: ' + bp.max, bp.x + bp.width/2, bp.medianY)"
                    (mouseleave)="clearTooltip()" />
              <line [attr.x1]="bp.x" [attr.y1]="bp.medianY" [attr.x2]="bp.x + bp.width" [attr.y2]="bp.medianY" [attr.stroke]="theme().secondary" stroke-width="2" />
              <text [attr.x]="bp.x + bp.width/2" y="200" text-anchor="middle" class="fill-slate-400 text-[10px]">{{ bp.group }}</text>
            }
          </svg>
        }

        <!-- 17. BULLET CHART -->
        @if (chartType() === 'bullet') {
          <div class="w-full max-h-full overflow-y-auto flex flex-col gap-3 px-2 py-2">
            @for (item of bulletData(); track item.metric) {
              <div class="flex flex-col gap-1">
                <div class="flex justify-between text-xs font-semibold text-slate-300">
                  <span class="truncate max-w-[60%]">{{ item.metric }}</span>
                  <span class="text-cyan-400 font-mono">{{ formatValue(item.actual) }} / {{ formatValue(item.target) }}</span>
                </div>
                <div class="relative w-full h-5 rounded bg-slate-800 overflow-hidden flex items-center">
                  <div class="absolute left-0 top-0 bottom-0 bg-rose-500/15 w-[33%]"></div>
                  <div class="absolute left-[33%] top-0 bottom-0 bg-amber-500/15 w-[33%]"></div>
                  <div class="absolute left-[66%] top-0 bottom-0 bg-emerald-500/15 w-[34%]"></div>
                  <div class="h-3 rounded relative z-10"
                       [style.background]="'linear-gradient(to right, ' + theme().primary + ', ' + theme().secondary + ')'"
                       [style.width.%]="item.actualPct"></div>
                  <div class="absolute top-0 bottom-0 w-1 bg-white shadow-md z-20" [style.left.%]="item.targetPct"></div>
                </div>
              </div>
            }
          </div>
        }

        <!-- 18. CANDLESTICK (OHLC) CHART -->
        @if (chartType() === 'candlestick') {
          <svg viewBox="0 0 500 220" class="w-full h-full overflow-visible">
            <line x1="30" y1="190" x2="480" y2="190" stroke="rgba(255,255,255,0.15)" stroke-width="1.5" />
            @for (candle of candlestickData(); track $index) {
              <line [attr.x1]="candle.x" [attr.y1]="candle.highY" [attr.x2]="candle.x" [attr.y2]="candle.lowY" [attr.stroke]="candle.bullish ? '#10b981' : '#f43f5e'" stroke-width="1.5" />
              <rect [attr.x]="candle.x - 6" [attr.y]="candle.bodyY" width="12" [attr.height]="candle.bodyHeight"
                    [attr.fill]="candle.bullish ? '#10b981' : '#f43f5e'" rx="2" ry="2"
                    class="cursor-pointer hover:brightness-125"
                    (mouseenter)="setTooltip(candle.time, 'Open: ' + candle.open + ' | Close: ' + candle.close + ' | High: ' + candle.high + ' | Low: ' + candle.low, candle.x, candle.bodyY)"
                    (mouseleave)="clearTooltip()" />
              <text [attr.x]="candle.x" y="210" text-anchor="middle" class="fill-slate-400 text-[9px]">{{ candle.timeShort }}</text>
            }
          </svg>
        }

        <!-- 19. POLAR / ROSE AREA CHART -->
        @if (chartType() === 'polar') {
          <div class="flex items-center justify-center gap-4 w-full h-full max-h-full">
            <svg viewBox="0 0 220 220" class="w-48 h-48 max-h-full max-w-full overflow-visible">
              <circle cx="110" cy="110" r="30" fill="none" stroke="rgba(255,255,255,0.06)" />
              <circle cx="110" cy="110" r="60" fill="none" stroke="rgba(255,255,255,0.06)" />
              <circle cx="110" cy="110" r="90" fill="none" stroke="rgba(255,255,255,0.06)" />
              @for (petal of polarData(); track petal.label) {
                <path [attr.d]="petal.path" [attr.fill]="petal.color" fill-opacity="0.65" stroke="#ffffff" stroke-width="1"
                      class="cursor-pointer transition-all hover:scale-105 origin-[110px_110px]"
                      (mouseenter)="setTooltip(petal.label, petal.formattedValue, 110, 110)" (mouseleave)="clearTooltip()" />
              }
            </svg>
            @if (showLegend()) {
              <div class="flex flex-col gap-1 max-h-44 overflow-y-auto text-xs">
                @for (petal of polarData(); track petal.label) {
                  <div class="flex items-center gap-1.5 text-slate-300">
                    <span class="h-2.5 w-2.5 rounded-full shrink-0" [style.background-color]="petal.color"></span>
                    <span class="truncate max-w-[90px]">{{ petal.label }}</span>
                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- 20. SANKEY FLOW DIAGRAM -->
        @if (chartType() === 'sankey') {
          <div class="w-full flex items-center justify-between px-4 py-2">
            <div class="flex flex-col gap-2.5">
              @for (src of sankeyData().sources; track src) {
                <div class="bg-indigo-600/30 border border-indigo-500/40 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white w-28 truncate text-center" [title]="src">{{ src }}</div>
              }
            </div>
            <svg viewBox="0 0 200 160" class="flex-1 h-36">
              <path d="M 0 25 C 100 25, 100 25, 200 25" fill="none" [attr.stroke]="theme().primary" stroke-width="16" stroke-opacity="0.35" />
              <path d="M 0 80 C 100 80, 100 80, 200 80" fill="none" [attr.stroke]="theme().secondary" stroke-width="22" stroke-opacity="0.35" />
              <path d="M 0 135 C 100 135, 100 80, 200 80" fill="none" [attr.stroke]="theme().palette[2]" stroke-width="14" stroke-opacity="0.35" />
            </svg>
            <div class="flex flex-col gap-2.5">
              @for (tgt of sankeyData().targets; track tgt) {
                <div class="bg-purple-600/30 border border-purple-500/40 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white w-28 truncate text-center" [title]="tgt">{{ tgt }}</div>
              }
            </div>
          </div>
        }

        <!-- 21. SPARKLINE KPI CARD -->
        @if (chartType() === 'sparkline') {
          <div class="w-full flex flex-col justify-center items-center py-3">
            <span class="text-4xl font-extrabold text-white tracking-tight font-mono">{{ sparklineData().currentValue }}</span>
            <div class="flex items-center gap-1.5 mt-2">
              <span [class]="sparklineData().isPositive ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' : 'text-rose-400 bg-rose-500/10 border-rose-500/20'"
                    class="px-2 py-0.5 rounded text-xs font-bold flex items-center gap-1 border">
                {{ sparklineData().trend }}
              </span>
              <span class="text-slate-400 text-xs">{{ sparklineData().subtitle }}</span>
            </div>
            <svg viewBox="0 0 280 60" class="w-64 h-16 mt-3">
              <path [attr.d]="sparklineData().path" fill="none" [attr.stroke]="sparklineData().isPositive ? '#10b981' : '#f43f5e'" stroke-width="2.5" stroke-linecap="round" />
            </svg>
          </div>
        }

        <!-- 22. CHORD / NETWORK MATRIX -->
        @if (chartType() === 'chord') {
          <div class="flex items-center justify-center w-full h-full max-h-full">
            <svg viewBox="0 0 220 220" class="w-52 h-52 max-h-full max-w-full overflow-visible">
              <circle cx="110" cy="110" r="90" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="6" />
              <path d="M 110 20 Q 110 110 200 110" fill="none" [attr.stroke]="theme().palette[0]" stroke-width="4" stroke-opacity="0.45" />
              <path d="M 200 110 Q 110 110 110 200" fill="none" [attr.stroke]="theme().palette[1]" stroke-width="3" stroke-opacity="0.45" />
              <path d="M 110 200 Q 110 110 20 110" fill="none" [attr.stroke]="theme().palette[2]" stroke-width="5" stroke-opacity="0.45" />
              <path d="M 20 110 Q 110 110 110 20" fill="none" [attr.stroke]="theme().palette[3]" stroke-width="4" stroke-opacity="0.45" />
              @for (node of chordNodes(); track $index) {
                <circle [attr.cx]="node.cx" [attr.cy]="node.cy" r="6" [attr.fill]="node.color" />
                <text [attr.x]="node.lx" [attr.y]="node.ly" [attr.text-anchor]="node.anchor" class="fill-white text-[9px] font-bold">{{ node.label }}</text>
              }
            </svg>
          </div>
        }
        }

        <!-- Hover Tooltip Overlay -->
        @if (tooltip().show) {
          <div class="absolute z-30 pointer-events-none rounded-lg bg-slate-950/95 border border-white/10 px-3 py-2 text-xs shadow-2xl backdrop-blur-md"
               [style.left.px]="tooltip().x"
               [style.top.px]="tooltip().y - 45">
            <p class="font-semibold text-slate-300">{{ tooltip().title }}</p>
            <p class="text-cyan-400 font-bold mt-0.5 font-mono">{{ tooltip().value }}</p>
          </div>
        }
      </div>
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
export class ChartComponent {
  protected readonly Math = Math;

  id = input<string>('');
  props = input.required<any>();
  events = input<any[]>([]);
  showCustomizeButton = input<boolean>(false);
  customizeRequested = output<void>();

  private actionService = inject(A2UIActionService);
  private dashboardService = inject(DashboardService);

  @ViewChild('turboCanvas') turboCanvasRef?: ElementRef<HTMLCanvasElement>;

  userTurboMode = signal<boolean | null>(null);

  isCanvasMode = computed(() => {
    if (this.userTurboMode() !== null) return this.userTurboMode()!;
    const count = this.processedData()?.length || 0;
    const type = this.chartType();
    return count >= 30 && ['line', 'bar', 'column', 'scatter', 'bubble', 'stacked_area', 'sparkline'].includes(type);
  });

  private canvasHoverPoints: Array<{ x: number; y: number; label: string; value: any }> = [];

  constructor() {
    effect(() => {
      const mode = this.isCanvasMode();
      this.processedData();
      this.chartType();
      this.viewportHeightPx();
      this.theme();
      if (mode) {
        requestAnimationFrame(() => this.drawCanvas());
      }
    });
  }

  toggleTurboMode(): void {
    const current = this.isCanvasMode();
    this.userTurboMode.set(!current);
    setTimeout(() => {
      if (this.isCanvasMode()) {
        this.drawCanvas();
      }
    }, 50);
  }

  chartType = computed(() => {
    return this.props().chartType || 'line';
  });

  theme = computed(() => {
    const key = this.props().colorTheme || 'indigo';
    return COLOR_THEMES[key] || COLOR_THEMES['indigo'];
  });

  showLegend = computed(() => this.props().showLegend !== false);
  showGrid = computed(() => this.props().showGrid !== false);
  showDataLabels = computed(() => !!this.props().showDataLabels);
  smoothCurve = computed(() => !!this.props().smoothCurve);

  containerHeightPx = computed(() => {
    const h = this.props().widgetHeight || this.props().height;
    if (typeof h === 'number') return h;
    if (h === 'compact') return 260;
    if (h === 'tall') return 480;
    if (h === 'hero') return 600;
    return 340;
  });

  viewportHeightPx = computed(() => {
    return Math.max(160, this.containerHeightPx() - 90);
  });

  chartTypeLabel = computed(() => {
    return this.chartType().replace(/_/g, ' ').toUpperCase();
  });

  tooltip = signal({ show: false, title: '', value: '', x: 0, y: 0 });

  setTooltip(title: string, value: any, x: number, y: number): void {
    this.tooltip.set({ show: true, title, value: String(value), x: Math.max(10, Math.min(x, 380)), y: Math.max(45, y) });
  }

  clearTooltip(): void {
    this.tooltip.set({ show: false, title: '', value: '', x: 0, y: 0 });
  }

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
    const data = this.processedData();
    this.actionService.handleAction({
      type: 'EXPORT_DATA',
      target: '',
      parameter: JSON.stringify(data)
    });
  }

  filteredData = computed(() => {
    const rawData = this.props().data || [];
    const filterVal = this.activeFilterValue();
    if (!filterVal) return rawData;

    return rawData.filter((row: any) =>
      Object.values(row).some(val =>
        String(val).toLowerCase() === filterVal.toLowerCase()
      )
    );
  });

  // Dynamic Column Inference from actual data rows
  private rowKeys = computed<string[]>(() => {
    const data = this.filteredData();
    if (!data.length) return [];
    return Object.keys(data[0]).filter(k => k !== 'tenant_id' && k !== 'id');
  });

  private numericKeys = computed<string[]>(() => {
    const data = this.filteredData();
    if (!data.length) return [];
    return this.rowKeys().filter(k => typeof data[0][k] === 'number');
  });

  private categoricalKeys = computed<string[]>(() => {
    const data = this.filteredData();
    if (!data.length) return [];
    return this.rowKeys().filter(k => typeof data[0][k] !== 'number');
  });

  resolvedXKey = computed<string>(() => {
    const keys = this.rowKeys();
    const x = this.props().xAxis;
    if (x && keys.includes(x)) return x;
    const lbl = this.props().labelKey;
    if (lbl && keys.includes(lbl)) return lbl;
    return this.categoricalKeys()[0] || keys[0] || 'date';
  });

  resolvedYKey = computed<string>(() => {
    const keys = this.rowKeys();
    const y = this.props().yAxis;
    if (y && keys.includes(y)) return y;
    const val = this.props().valueKey;
    if (val && keys.includes(val)) return val;
    return this.numericKeys()[0] || keys.find(k => k !== this.resolvedXKey()) || keys[0] || 'amount';
  });

  resolvedLabelKey = computed<string>(() => {
    const keys = this.rowKeys();
    const lbl = this.props().labelKey;
    if (lbl && keys.includes(lbl)) return lbl;
    const x = this.props().xAxis;
    if (x && keys.includes(x)) return x;
    return this.categoricalKeys()[0] || keys[0] || 'plan';
  });

  resolvedValueKey = computed<string>(() => {
    const keys = this.rowKeys();
    const val = this.props().valueKey;
    if (val && keys.includes(val)) return val;
    const y = this.props().yAxis;
    if (y && keys.includes(y)) return y;
    return this.numericKeys()[0] || keys.find(k => k !== this.resolvedLabelKey()) || keys[0] || 'count';
  });

  resolvedSeriesKeys = computed<string[]>(() => {
    const custom = this.props().seriesKeys;
    const nums = this.numericKeys();
    if (Array.isArray(custom) && custom.length > 0) {
      const valid = custom.filter((k: string) => this.rowKeys().includes(k));
      if (valid.length > 0) return valid;
    }
    if (nums.length > 0) return nums.slice(0, 4);
    return [this.resolvedYKey()];
  });

  // Sort & Limit pipeline
  processedData = computed(() => {
    let data = [...(this.filteredData() || [])];
    const sortBy = this.props().sortBy || 'none';
    const valKey = this.resolvedValueKey();
    const lblKey = this.resolvedLabelKey();

    if (sortBy === 'value_desc') {
      data.sort((a, b) => (Number(b[valKey]) || 0) - (Number(a[valKey]) || 0));
    } else if (sortBy === 'value_asc') {
      data.sort((a, b) => (Number(a[valKey]) || 0) - (Number(b[valKey]) || 0));
    } else if (sortBy === 'label_asc') {
      data.sort((a, b) => String(a[lblKey] ?? '').localeCompare(String(b[lblKey] ?? '')));
    } else if (sortBy === 'label_desc') {
      data.sort((a, b) => String(b[lblKey] ?? '').localeCompare(String(a[lblKey] ?? '')));
    }

    const maxItems = Number(this.props().maxItems);
    if (Number.isFinite(maxItems) && maxItems > 0) {
      data = data.slice(0, maxItems);
    }

    return data;
  });

  formatNumber(val: number): string {
    if (!Number.isFinite(val)) return '0';
    if (Math.abs(val) >= 1_000_000) return (val / 1_000_000).toFixed(1) + 'M';
    if (Math.abs(val) >= 1_000) return (val / 1_000).toFixed(1) + 'k';
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  }

  formatValue(val: any): string {
    const num = Number(val);
    const prefix = this.props().numberPrefix ? String(this.props().numberPrefix) : '';
    const suffix = this.props().numberSuffix ? String(this.props().numberSuffix) : '';
    if (Number.isFinite(num)) {
      return `${prefix}${this.formatNumber(num)}${suffix}`;
    }
    return `${prefix}${String(val ?? '')}${suffix}`;
  }

  // 1. Line / Area Chart Computations
  lineMaxVal = computed(() => {
    const data = this.processedData();
    if (!data.length) return 100;
    const yAxisKey = this.resolvedYKey();
    return Math.max(...data.map((d: any) => Number(d[yAxisKey]) || 0), 10);
  });
  lineMinVal = computed(() => 0);
  lineMidVal = computed(() => Math.round(this.lineMaxVal() / 2));

  linePoints = computed(() => {
    const data = this.processedData();
    if (data.length === 0) return [];
    const xAxisKey = this.resolvedXKey();
    const yAxisKey = this.resolvedYKey();

    const maxVal = this.lineMaxVal();
    const minVal = this.lineMinVal();
    const valRange = maxVal - minVal || 1;

    const w = 440;
    const h = 170;
    const startX = 40;
    const startY = 190;

    return data.map((d: any, idx: number) => {
      const x = data.length === 1 ? startX + w / 2 : startX + (idx / Math.max(data.length - 1, 1)) * w;
      const val = Number(d[yAxisKey]) || 0;
      const y = startY - ((val - minVal) / valRange) * h;
      const label = String(d[xAxisKey] ?? idx);
      const labelShort = label.length > 10 && /^\d{4}-\d{2}-\d{2}/.test(label) ? label.substring(5, 10) : (label.length > 9 ? label.substring(0, 9) + '…' : label);
      return { x, y, label, labelShort, value: val };
    });
  });

  linePath = computed(() => {
    const pts = this.linePoints();
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    if (this.smoothCurve()) {
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = (p0.x + p1.x) / 2;
        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
      return d;
    }
    return pts.map((p: any, idx: number) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  });

  lineAreaPath = computed(() => {
    const pts = this.linePoints();
    if (pts.length === 0) return '';
    return `${this.linePath()} L ${pts[pts.length - 1].x} 190 L ${pts[0].x} 190 Z`;
  });

  // 2. Bar Data
  barMaxVal = computed(() => {
    const data = this.processedData();
    if (!data.length) return 100;
    const yAxisKey = this.resolvedYKey();
    return Math.max(...data.map((d: any) => Number(d[yAxisKey]) || 0), 1);
  });

  barData = computed(() => {
    const data = this.processedData();
    if (data.length === 0) return [];
    const xAxisKey = this.resolvedXKey();
    const yAxisKey = this.resolvedYKey();

    const maxVal = this.barMaxVal();
    const w = 440;
    const h = 170;
    const startX = 40;
    const startY = 190;
    const barSpacing = w / data.length;
    const barWidth = Math.min(barSpacing * 0.65, 44);

    return data.map((d: any, idx: number) => {
      const val = Number(d[yAxisKey]) || 0;
      const bHeight = Math.max((val / maxVal) * h, 4);
      const x = startX + idx * barSpacing + (barSpacing - barWidth) / 2;
      const y = startY - bHeight;
      const label = String(d[xAxisKey] ?? idx);
      const labelShort = label.length > 10 ? label.substring(0, 9) + '…' : label;
      return { x, y, width: barWidth, height: bHeight, label, labelShort, value: val };
    });
  });

  // 3. Horizontal Bar Data
  horizontalBarData = computed(() => {
    const data = this.processedData();
    const labelKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();

    const values = data.map((d: any) => Number(d[valKey]) || 0);
    const maxVal = Math.max(...values, 1);

    const limit = Number(this.props().maxItems) > 0 ? Number(this.props().maxItems) : 12;
    return data.slice(0, limit).map((d: any) => {
      const val = Number(d[valKey]) || 0;
      const pct = Math.max(2, Math.round((val / maxVal) * 100));
      return {
        label: String(d[labelKey] ?? ''),
        value: val,
        formattedValue: this.formatValue(val),
        pct
      };
    });
  });

  // 4. Stacked Bar Data (Dynamic multi-series)
  stackedLegend = computed(() => {
    const palette = this.theme().palette;
    return this.resolvedSeriesKeys().map((k, idx) => ({
      key: k,
      label: k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      color: palette[idx % palette.length]
    }));
  });

  stackedBarData = computed(() => {
    const data = this.processedData();
    if (!data.length) return [];
    const labelKey = this.resolvedXKey();
    const series = this.resolvedSeriesKeys();
    const palette = this.theme().palette;

    const w = 440;
    const startX = 40;
    const startY = 180;
    const maxH = 155;
    const slice = data.slice(0, 10);
    const barSpacing = w / Math.max(slice.length, 1);
    const barWidth = Math.min(barSpacing * 0.6, 40);

    const rowTotals = slice.map(d => series.reduce((acc, k) => acc + Math.max(0, Number(d[k]) || 0), 0));
    const maxTotal = Math.max(...rowTotals, 1);

    return slice.map((d: any, idx: number) => {
      const x = startX + idx * barSpacing + (barSpacing - barWidth) / 2;
      let accY = startY;
      const segments = series.map((k, sIdx) => {
        const val = Math.max(0, Number(d[k]) || 0);
        const segH = (val / maxTotal) * maxH;
        accY -= segH;
        return {
          key: k.replace(/_/g, ' '),
          value: val,
          height: segH,
          y: accY,
          color: palette[sIdx % palette.length]
        };
      });
      const label = String(d[labelKey] || `Node ${idx + 1}`);
      const labelShort = label.length > 9 ? label.substring(0, 8) + '…' : label;
      return { x, width: barWidth, label, labelShort, segments };
    });
  });

  // 5. Pie & Donut Computations
  pieSlices = computed(() => {
    const data = this.processedData();
    if (data.length === 0) return [];
    const labelKey = this.resolvedLabelKey();
    const valueKey = this.resolvedValueKey();

    const total = data.reduce((acc: number, d: any) => acc + Math.max(0, Number(d[valueKey]) || 0), 0);
    const colors = this.theme().palette;
    let accAngle = 0;

    return data.slice(0, 12).map((d: any, idx: number) => {
      const val = Math.max(0, Number(d[valueKey]) || 0);
      const pct = total > 0 ? (val / total) * 100 : 0;
      const angle = total > 0 ? Math.min(359.9, (val / total) * 360) : 0;

      const rad1 = (accAngle - 90) * Math.PI / 180;
      const rad2 = (accAngle + angle - 90) * Math.PI / 180;
      accAngle += angle;

      const cx = 100;
      const cy = 100;
      const r = 85;

      const x1 = cx + r * Math.cos(rad1);
      const y1 = cy + r * Math.sin(rad1);
      const x2 = cx + r * Math.cos(rad2);
      const y2 = cy + r * Math.sin(rad2);

      const largeArc = angle > 180 ? 1 : 0;
      const path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;

      return {
        path,
        label: String(d[labelKey] ?? `Item ${idx + 1}`),
        value: val,
        percentage: pct.toFixed(1),
        color: colors[idx % colors.length]
      };
    });
  });

  totalPieValue = computed(() => {
    const data = this.processedData();
    const valueKey = this.resolvedValueKey();
    const total = data.reduce((acc: number, d: any) => acc + (Number(d[valueKey]) || 0), 0);
    return this.formatValue(total);
  });

  // 7. Stacked Area Layers (Dynamic)
  stackedAreaLayers = computed(() => {
    const data = this.processedData();
    const palette = this.theme().palette;
    if (!data.length) {
      return [
        { key: 's1', label: 'Primary', color: palette[0], areaPath: 'M 40 160 Q 150 140 260 150 T 480 120 L 480 190 L 40 190 Z' },
        { key: 's2', label: 'Secondary', color: palette[1], areaPath: 'M 40 110 Q 150 80 260 100 T 480 60 L 480 120 Q 370 140 260 150 T 40 160 Z' }
      ];
    }

    const series = this.resolvedSeriesKeys();
    const w = 440;
    const h = 165;
    const startX = 40;
    const startY = 190;

    // Cumulative sums per point across series
    const cumTotals = data.map(d => {
      let sum = 0;
      return series.map(k => {
        sum += Math.max(0, Number(d[k]) || 0);
        return sum;
      });
    });
    const maxVal = Math.max(...cumTotals.map(arr => arr[arr.length - 1] || 0), 1);

    return series.map((k, sIdx) => {
      const topPts = data.map((_, i) => {
        const x = data.length === 1 ? startX + w / 2 : startX + (i / Math.max(data.length - 1, 1)) * w;
        const y = startY - (cumTotals[i][sIdx] / maxVal) * h;
        return `${x} ${y}`;
      });
      const bottomPts = data.map((_, i) => {
        const revI = data.length - 1 - i;
        const x = data.length === 1 ? startX + w / 2 : startX + (revI / Math.max(data.length - 1, 1)) * w;
        const prevCum = sIdx === 0 ? 0 : cumTotals[revI][sIdx - 1];
        const y = startY - (prevCum / maxVal) * h;
        return `${x} ${y}`;
      });

      const areaPath = `M ${topPts[0]} ${topPts.slice(1).map(p => 'L ' + p).join(' ')} ${bottomPts.map(p => 'L ' + p).join(' ')} Z`;
      return {
        key: k,
        label: k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        color: palette[sIdx % palette.length],
        areaPath
      };
    });
  });

  stackedAreaXLabels = computed(() => {
    const data = this.processedData();
    if (!data.length) return [];
    const xKey = this.resolvedXKey();
    const w = 440;
    const startX = 40;
    const step = data.length > 6 ? Math.ceil(data.length / 6) : 1;
    return data
      .map((d, idx) => ({ d, idx }))
      .filter(({ idx }) => idx % step === 0)
      .map(({ d, idx }) => {
        const raw = String(d[xKey] ?? idx);
        const label = raw.length > 10 && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.substring(5, 10) : raw.substring(0, 8);
        const x = data.length === 1 ? startX + w / 2 : startX + (idx / Math.max(data.length - 1, 1)) * w;
        return { x, label };
      });
  });

  // 8. Scatter & Bubble Data (Real numeric scaling)
  scatterMeta = computed(() => {
    const data = this.processedData();
    const xAxisKey = this.resolvedXKey();
    const yAxisKey = this.resolvedYKey();
    const xs = data.map((d, i) => Number.isFinite(Number(d[xAxisKey])) ? Number(d[xAxisKey]) : i + 1);
    const ys = data.map(d => Number(d[yAxisKey]) || 0);
    return {
      xMin: xs.length ? Math.min(...xs) : 0,
      xMax: xs.length ? Math.max(...xs) : 100,
      yMin: ys.length ? Math.min(0, ...ys) : 0,
      yMax: ys.length ? Math.max(...ys, 10) : 100
    };
  });

  scatterPoints = computed(() => {
    const data = this.processedData();
    if (!data.length) return [];
    const xAxisKey = this.resolvedXKey();
    const yAxisKey = this.resolvedYKey();
    const lblKey = this.resolvedLabelKey();
    const meta = this.scatterMeta();
    const xRange = meta.xMax - meta.xMin || 1;
    const yRange = meta.yMax - meta.yMin || 1;

    return data.map((d: any, idx: number) => {
      const rawX = Number.isFinite(Number(d[xAxisKey])) ? Number(d[xAxisKey]) : idx + 1;
      const rawY = Number(d[yAxisKey]) || 0;
      const x = 50 + ((rawX - meta.xMin) / xRange) * 420;
      const y = 185 - ((rawY - meta.yMin) / yRange) * 155;
      return {
        x,
        y,
        r: 5.5,
        label: String(d[lblKey] ?? `Point ${idx + 1}`),
        tooltipValue: `${xAxisKey}: ${this.formatNumber(rawX)} | ${yAxisKey}: ${this.formatValue(rawY)}`
      };
    });
  });

  bubbleData = computed(() => {
    const data = this.processedData();
    const colors = this.theme().palette;
    if (!data.length) return [];

    const xKey = this.resolvedXKey();
    const yKey = this.resolvedYKey();
    const sizeKey = this.props().sizeKey || this.numericKeys()[2] || yKey;
    const lblKey = this.resolvedLabelKey();

    const xs = data.map((d, i) => Number.isFinite(Number(d[xKey])) ? Number(d[xKey]) : i + 1);
    const ys = data.map(d => Number(d[yKey]) || 0);
    const ss = data.map(d => Math.abs(Number(d[sizeKey]) || 10));

    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const yMin = Math.min(0, ...ys);
    const yMax = Math.max(...ys, 10);
    const sMax = Math.max(...ss, 1);

    return data.slice(0, 15).map((d: any, idx: number) => {
      const rawX = Number.isFinite(Number(d[xKey])) ? Number(d[xKey]) : idx + 1;
      const rawY = Number(d[yKey]) || 0;
      const rawS = Math.abs(Number(d[sizeKey]) || 10);
      const x = 60 + ((rawX - xMin) / (xMax - xMin || 1)) * 390;
      const y = 175 - ((rawY - yMin) / (yMax - yMin || 1)) * 135;
      const radius = 10 + (rawS / sMax) * 18;
      const label = String(d[lblKey] || `Node ${idx + 1}`);
      return {
        x,
        y,
        radius,
        label,
        labelShort: label.substring(0, 4),
        color: colors[idx % colors.length],
        tooltip: `${yKey}: ${this.formatValue(rawY)} | ${sizeKey}: ${this.formatNumber(rawS)}`
      };
    });
  });

  // 10. Heatmap (Dynamic axes & scaling)
  heatmapRows = computed(() => {
    const data = this.processedData();
    const yAxisKey = this.resolvedYKey() !== this.resolvedValueKey() && typeof data[0]?.[this.resolvedYKey()] !== 'number'
      ? this.resolvedYKey()
      : (this.categoricalKeys()[0] || this.resolvedXKey());
    const explicitY = this.props().yAxis;
    const key = explicitY && data[0]?.[explicitY] !== undefined && typeof data[0][explicitY] !== 'number' ? explicitY : yAxisKey;
    return Array.from(new Set(data.map((d: any) => String(d[key] ?? 'Row')))).slice(0, 8);
  });

  heatmapCols = computed(() => {
    const data = this.processedData();
    const explicitX = this.props().xAxis;
    const catKeys = this.categoricalKeys();
    const key = explicitX && data[0]?.[explicitX] !== undefined && typeof data[0][explicitX] !== 'number'
      ? explicitX
      : (catKeys[1] || catKeys[0] || this.resolvedXKey());
    return Array.from(new Set(data.map((d: any) => String(d[key] ?? 'Col')))).slice(0, 8);
  });

  private heatmapMaxVal = computed(() => {
    const data = this.processedData();
    const valKey = this.props().valueKey || this.props().value || this.resolvedValueKey();
    return Math.max(...data.map(d => Number(d[valKey]) || 0), 1);
  });

  getHeatmapCell(row: any, col: any) {
    const data = this.processedData();
    const catKeys = this.categoricalKeys();
    const yKey = (this.props().yAxis && typeof data[0]?.[this.props().yAxis] !== 'number') ? this.props().yAxis : (catKeys[0] || this.resolvedXKey());
    const xKey = (this.props().xAxis && typeof data[0]?.[this.props().xAxis] !== 'number') ? this.props().xAxis : (catKeys[1] || catKeys[0] || this.resolvedXKey());
    const valKey = this.props().valueKey || this.props().value || this.resolvedValueKey();

    const match = data.find((d: any) => String(d[yKey]) === row && String(d[xKey]) === col);
    const val = match ? Number(match[valKey]) || 0 : 0;
    const intensity = Math.min(val / this.heatmapMaxVal(), 1);
    return {
      value: val,
      valueShort: this.formatNumber(val),
      color: `rgba(16, 185, 129, ${0.12 + intensity * 0.85})`
    };
  }

  // 11. Gauge
  gaugeValue = computed(() => {
    const data = this.processedData();
    if (!data.length) return 87;
    const valKey = this.resolvedValueKey();
    const raw = Number(data[0][valKey]) || 87;
    return Math.min(Math.max(Math.round(raw), 0), 100);
  });

  gaugeOffset = computed(() => {
    const circ = 251.327;
    return circ * (1 - this.gaugeValue() / 100);
  });

  // 12. Radar / Spider Data (Dynamic from rows or multi-numeric columns)
  radarAxes = computed(() => {
    const data = this.processedData();
    let categories = ['Coverage', 'Throughput', 'Latency', 'SLA', 'Retention', 'Satisfaction'];
    let values = [88, 72, 94, 91, 80, 85];

    if (data.length >= 3) {
      const lblKey = this.resolvedLabelKey();
      const valKey = this.resolvedValueKey();
      const slice = data.slice(0, 8);
      const rawVals = slice.map(d => Math.max(0, Number(d[valKey]) || 0));
      const maxVal = Math.max(...rawVals, 1);
      categories = slice.map((d, i) => String(d[lblKey] ?? `Metric ${i + 1}`));
      values = rawVals.map(v => Math.round((v / maxVal) * 100));
    } else if (data.length > 0 && this.numericKeys().length >= 3) {
      const numKeys = this.numericKeys().slice(0, 6);
      const rawVals = numKeys.map(k => Math.max(0, Number(data[0][k]) || 0));
      const maxVal = Math.max(...rawVals, 1);
      categories = numKeys.map(k => k.replace(/_/g, ' '));
      values = rawVals.map(v => Math.round((v / maxVal) * 100));
    }

    const cx = 120;
    const cy = 120;
    const r = 85;

    return categories.map((cat, idx) => {
      const angle = (idx / categories.length) * 2 * Math.PI - Math.PI / 2;
      const x = cx + r * Math.cos(angle);
      const y = cy + r * Math.sin(angle);
      const labelX = cx + (r + 18) * Math.cos(angle);
      const labelY = cy + (r + 18) * Math.sin(angle) + 3;

      const dataR = (values[idx] / 100) * r;
      const dataX = cx + dataR * Math.cos(angle);
      const dataY = cy + dataR * Math.sin(angle);

      return {
        label: cat,
        labelShort: cat.length > 10 ? cat.substring(0, 9) + '…' : cat,
        value: values[idx],
        x, y, labelX, labelY, dataX, dataY
      };
    });
  });

  getRadarPolygonPoints(scale: number): string {
    const axes = this.radarAxes();
    const cx = 120;
    const cy = 120;
    return axes.map((a: any) => {
      const x = cx + (a.x - cx) * scale;
      const y = cy + (a.y - cy) * scale;
      return `${x},${y}`;
    }).join(' ');
  }

  radarDataPolygon = computed(() => {
    return this.radarAxes().map((a: any) => `${a.dataX},${a.dataY}`).join(' ');
  });

  // 13. Treemap Data
  treemapData = computed(() => {
    const spans = ['col-span-3 row-span-2', 'col-span-3 row-span-1', 'col-span-3 row-span-1', 'col-span-2 row-span-1', 'col-span-2 row-span-1', 'col-span-2 row-span-1'];
    const colors = this.theme().palette;
    const data = this.processedData();
    const lblKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();

    const list = data.length ? data.slice(0, 6) : [
      { [lblKey]: 'Kabul Metro', [valKey]: 45000 },
      { [lblKey]: 'Herat West', [valKey]: 28000 },
      { [lblKey]: 'Mazar North', [valKey]: 24000 },
      { [lblKey]: 'Kandahar South', [valKey]: 19000 },
      { [lblKey]: 'Jalalabad East', [valKey]: 15000 },
      { [lblKey]: 'Kunduz Border', [valKey]: 9500 }
    ];

    const total = list.reduce((acc: number, d: any) => acc + Math.max(0, Number(d[valKey]) || 1), 0) || 1;

    return list.map((item: any, idx: number) => {
      const val = Number(item[valKey]) || 0;
      return {
        label: String(item[lblKey] ?? `Node ${idx + 1}`),
        value: val,
        formattedValue: this.formatValue(val),
        share: Math.round((val / total) * 100),
        spanClass: spans[idx % spans.length],
        color: colors[idx % colors.length]
      };
    });
  });

  // 14. Funnel Data (Dynamic from rows)
  funnelData = computed(() => {
    const data = this.processedData();
    const colors = this.theme().palette;
    if (!data.length) {
      return [
        { label: 'Total Network Impressions', count: '1,250,000', pct: 100, widthPct: 100, color: colors[0] },
        { label: 'SIM Activations', count: '640,000', pct: 51, widthPct: 82, color: colors[1] },
        { label: 'Active Data Subscribers', count: '390,000', pct: 31, widthPct: 65, color: colors[2] },
        { label: 'Recurring Plan Users', count: '210,000', pct: 17, widthPct: 50, color: colors[3] },
        { label: 'VIP Retention Tier', count: '98,000', pct: 8, widthPct: 38, color: colors[4] }
      ];
    }

    const lblKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();
    const slice = [...data].sort((a, b) => (Number(b[valKey]) || 0) - (Number(a[valKey]) || 0)).slice(0, 7);
    const maxVal = Math.max(...slice.map(d => Number(d[valKey]) || 0), 1);

    return slice.map((d, idx) => {
      const val = Number(d[valKey]) || 0;
      const pct = Math.round((val / maxVal) * 100);
      return {
        label: String(d[lblKey] ?? `Stage ${idx + 1}`),
        count: this.formatValue(val),
        pct,
        widthPct: Math.max(28, pct),
        color: colors[idx % colors.length]
      };
    });
  });

  // 15. Waterfall Data (Dynamic from rows)
  waterfallData = computed(() => {
    const data = this.processedData();
    if (!data.length) {
      return [
        { label: 'Starting Rev', labelShort: 'Start', amount: '+$50k', runningTotal: '$50k', x: 40, y: 80, width: 45, height: 100, color: '#6366f1' },
        { label: 'Data Growth', labelShort: 'Data', amount: '+$35k', runningTotal: '$85k', x: 110, y: 40, width: 45, height: 40, color: '#10b981' },
        { label: 'Roaming Exp', labelShort: 'Roam', amount: '-$15k', runningTotal: '$70k', x: 180, y: 70, width: 45, height: 30, color: '#f43f5e' },
        { label: 'Voice Decline', labelShort: 'Voice', amount: '-$10k', runningTotal: '$60k', x: 250, y: 90, width: 45, height: 20, color: '#f43f5e' },
        { label: '5G Upsell', labelShort: '5G', amount: '+$25k', runningTotal: '$85k', x: 320, y: 45, width: 45, height: 45, color: '#10b981' },
        { label: 'Net Profit', labelShort: 'Net', amount: '$85k', runningTotal: '$85k', x: 400, y: 45, width: 50, height: 135, color: '#06b6d4' }
      ];
    }

    const lblKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();
    const slice = data.slice(0, 8);
    const w = 440;
    const startX = 35;
    const baseLineY = 180;
    const chartH = 150;
    const spacing = w / (slice.length + 1);
    const barW = Math.min(spacing * 0.65, 45);

    let running = 0;
    const steps = slice.map(d => {
      const val = Number(d[valKey]) || 0;
      const start = running;
      running += val;
      return { label: String(d[lblKey] ?? ''), val, start, end: running };
    });

    const maxPeak = Math.max(...steps.map(s => Math.max(s.start, s.end)), running, 1);

    const bars = steps.map((s, idx) => {
      const high = Math.max(s.start, s.end);
      const low = Math.min(s.start, s.end);
      const yTop = baseLineY - (high / maxPeak) * chartH;
      const yBottom = baseLineY - (low / maxPeak) * chartH;
      const height = Math.max(4, yBottom - yTop);
      return {
        label: s.label,
        labelShort: s.label.length > 8 ? s.label.substring(0, 7) + '…' : s.label,
        amount: (s.val >= 0 ? '+' : '') + this.formatValue(s.val),
        runningTotal: this.formatValue(s.end),
        x: startX + idx * spacing,
        y: yTop,
        width: barW,
        height,
        color: idx === 0 ? this.theme().primary : (s.val >= 0 ? '#10b981' : '#f43f5e')
      };
    });

    const totalH = Math.max(4, (running / maxPeak) * chartH);
    bars.push({
      label: 'Total',
      labelShort: 'Total',
      amount: this.formatValue(running),
      runningTotal: this.formatValue(running),
      x: startX + slice.length * spacing,
      y: baseLineY - totalH,
      width: barW,
      height: totalH,
      color: this.theme().secondary
    });

    return bars;
  });

  // 16. Boxplot Data
  boxplotData = computed(() => {
    const data = this.processedData();
    if (!data.length) {
      return [
        { group: 'Kabul', min: 120, median: 450, max: 920, x: 60, width: 50, minY: 30, maxY: 170, q1Y: 130, q3Y: 60, medianY: 90 },
        { group: 'Herat', min: 80, median: 320, max: 710, x: 160, width: 50, minY: 55, maxY: 175, q1Y: 140, q3Y: 85, medianY: 110 },
        { group: 'Mazar', min: 150, median: 510, max: 880, x: 260, width: 50, minY: 35, maxY: 165, q1Y: 120, q3Y: 55, medianY: 80 },
        { group: 'Kandahar', min: 90, median: 290, max: 640, x: 360, width: 50, minY: 70, maxY: 175, q1Y: 145, q3Y: 95, medianY: 125 }
      ];
    }

    const lblKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();
    const groups = new Map<string, number[]>();
    for (const d of data) {
      const g = String(d[lblKey] ?? 'Group');
      const v = Number(d[valKey]);
      if (Number.isFinite(v)) {
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push(v);
      }
    }

    const entries = Array.from(groups.entries()).slice(0, 6);
    const allNums = entries.flatMap(([, arr]) => arr);
    const gMax = Math.max(...allNums, 1);
    const gMin = Math.min(0, ...allNums);
    const range = gMax - gMin || 1;
    const toY = (v: number) => 175 - ((v - gMin) / range) * 145;
    const spacing = 420 / Math.max(entries.length, 1);

    return entries.map(([group, vals], idx) => {
      const sorted = [...vals].sort((a, b) => a - b);
      const min = sorted[0];
      const max = sorted[sorted.length - 1];
      const median = sorted[Math.floor(sorted.length / 2)];
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const minValSpread = sorted.length === 1 ? [min * 0.7, min, min * 1.2] : [min, median, max];
      const q1V = sorted.length === 1 ? min * 0.85 : q1;
      const q3V = sorted.length === 1 ? min * 1.1 : q3;

      return {
        group: group.length > 9 ? group.substring(0, 8) + '…' : group,
        min: Math.round(minValSpread[0]),
        median: Math.round(minValSpread[1]),
        max: Math.round(minValSpread[2]),
        x: 50 + idx * spacing,
        width: Math.min(48, spacing * 0.55),
        minY: toY(minValSpread[2]),
        maxY: toY(minValSpread[0]),
        q1Y: toY(q1V),
        q3Y: toY(q3V),
        medianY: toY(minValSpread[1])
      };
    });
  });

  // 17. Bullet Data
  bulletData = computed(() => {
    const data = this.processedData();
    if (!data.length) {
      return [
        { metric: 'Kabul Data Throughput (Gbps)', actual: 78, target: 85, actualPct: 78, targetPct: 85 },
        { metric: '5G Coverage Population SLA', actual: 92, target: 90, actualPct: 92, targetPct: 90 },
        { metric: 'Voice Quality MOS Index', actual: 68, target: 75, actualPct: 68, targetPct: 75 }
      ];
    }

    const lblKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();
    const targetKey = this.props().targetKey || (this.numericKeys()[1] && this.numericKeys()[1] !== valKey ? this.numericKeys()[1] : null);
    const slice = data.slice(0, 6);
    const maxVal = Math.max(...slice.map(d => Math.max(Number(d[valKey]) || 0, targetKey ? (Number(d[targetKey]) || 0) : 0)), 1);

    return slice.map((d, idx) => {
      const actual = Number(d[valKey]) || 0;
      const target = targetKey ? (Number(d[targetKey]) || actual * 1.1) : Math.round(maxVal * 0.85);
      const scaleMax = Math.max(maxVal, target, 1);
      return {
        metric: String(d[lblKey] ?? `Metric ${idx + 1}`),
        actual,
        target,
        actualPct: Math.min(100, Math.round((actual / scaleMax) * 100)),
        targetPct: Math.min(98, Math.round((target / scaleMax) * 100))
      };
    });
  });

  // 18. Candlestick Data
  candlestickData = computed(() => {
    const data = this.processedData();
    if (!data.length) {
      return [
        { time: '08:00 AM', timeShort: '08h', open: 120, high: 160, low: 110, close: 150, bullish: true, x: 70, highY: 40, lowY: 170, bodyY: 60, bodyHeight: 80 },
        { time: '11:00 AM', timeShort: '11h', open: 150, high: 175, low: 130, close: 140, bullish: false, x: 150, highY: 30, lowY: 160, bodyY: 80, bodyHeight: 40 },
        { time: '02:00 PM', timeShort: '14h', open: 140, high: 190, low: 135, close: 185, bullish: true, x: 230, highY: 20, lowY: 150, bodyY: 35, bodyHeight: 90 },
        { time: '05:00 PM', timeShort: '17h', open: 185, high: 210, low: 170, close: 200, bullish: true, x: 310, highY: 15, lowY: 120, bodyY: 25, bodyHeight: 50 },
        { time: '08:00 PM', timeShort: '20h', open: 200, high: 205, low: 160, close: 165, bullish: false, x: 390, highY: 20, lowY: 175, bodyY: 30, bodyHeight: 85 }
      ];
    }

    const xKey = this.resolvedXKey();
    const yKey = this.resolvedYKey();
    const slice = data.slice(0, 10);
    const vals = slice.map(d => Number(d[yKey]) || 0);
    const maxV = Math.max(...vals, 1) * 1.15;
    const minV = Math.min(0, ...vals);
    const range = maxV - minV || 1;
    const toY = (v: number) => 185 - ((v - minV) / range) * 155;
    const spacing = 420 / Math.max(slice.length, 1);

    return slice.map((d, idx) => {
      const close = Number(d[yKey]) || 0;
      const open = idx > 0 ? (Number(slice[idx - 1][yKey]) || close * 0.92) : close * 0.9;
      const high = Math.max(open, close) * 1.1;
      const low = Math.min(open, close) * 0.9;
      const bullish = close >= open;
      const bodyTop = toY(Math.max(open, close));
      const bodyBottom = toY(Math.min(open, close));
      const t = String(d[xKey] ?? idx);
      return {
        time: t,
        timeShort: t.length > 8 ? t.substring(5, 10) : t,
        open: Math.round(open),
        close: Math.round(close),
        high: Math.round(high),
        low: Math.round(low),
        bullish,
        x: 50 + idx * spacing + spacing / 2,
        highY: toY(high),
        lowY: toY(low),
        bodyY: bodyTop,
        bodyHeight: Math.max(6, bodyBottom - bodyTop)
      };
    });
  });

  // 19. Polar Data
  polarData = computed(() => {
    const data = this.processedData();
    const colors = this.theme().palette;
    const lblKey = this.resolvedLabelKey();
    const valKey = this.resolvedValueKey();

    const list = data.length ? data.slice(0, 8) : [
      { [lblKey]: 'KBL-01', [valKey]: 90 },
      { [lblKey]: 'KBL-02', [valKey]: 75 },
      { [lblKey]: 'HRT-01', [valKey]: 60 },
      { [lblKey]: 'MZR-01', [valKey]: 85 },
      { [lblKey]: 'KDH-01', [valKey]: 50 },
      { [lblKey]: 'JLD-01', [valKey]: 68 }
    ];

    const maxVal = Math.max(...list.map(d => Number(d[valKey]) || 0), 1);
    const cx = 110;
    const cy = 110;

    return list.map((d, idx) => {
      const angleStep = (2 * Math.PI) / list.length;
      const startAngle = idx * angleStep - Math.PI / 2;
      const endAngle = startAngle + angleStep;
      const val = Number(d[valKey]) || 0;
      const r = 20 + (val / maxVal) * 72;

      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);

      return {
        label: String(d[lblKey] ?? `Node ${idx + 1}`),
        formattedValue: this.formatValue(val),
        color: colors[idx % colors.length],
        path: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`
      };
    });
  });

  // 20. Sankey Data
  sankeyData = computed(() => {
    const data = this.processedData();
    if (data.length > 0 && this.categoricalKeys().length >= 2) {
      const c1 = this.categoricalKeys()[0];
      const c2 = this.categoricalKeys()[1];
      const sources = Array.from(new Set(data.map(d => String(d[c1])))).slice(0, 3);
      const targets = Array.from(new Set(data.map(d => String(d[c2])))).slice(0, 3);
      return { sources, targets };
    }
    if (data.length > 0) {
      const lblKey = this.resolvedLabelKey();
      const sources = data.slice(0, 3).map(d => String(d[lblKey] ?? 'Source'));
      return { sources, targets: ['Core Aggregator', 'Distribution Hub'] };
    }
    return {
      sources: ['4G Network', '5G High-Speed', 'Fiber Optics'],
      targets: ['Corporate Cloud', 'Mobile Consumers']
    };
  });

  // 21. Sparkline Data
  sparklineData = computed(() => {
    const data = this.processedData();
    const valKey = this.resolvedValueKey();
    if (!data.length) {
      return {
        currentValue: '$84,520',
        trend: '+14.8%',
        isPositive: true,
        subtitle: 'vs last 7 days',
        path: 'M 10 45 Q 60 55 100 35 T 180 20 T 270 10'
      };
    }

    const nums = data.map(d => Number(d[valKey]) || 0);
    const latest = nums[nums.length - 1];
    const first = nums[0] || 1;
    const deltaPct = first !== 0 ? ((latest - first) / Math.abs(first)) * 100 : 0;
    const minV = Math.min(...nums);
    const maxV = Math.max(...nums);
    const range = maxV - minV || 1;

    const pts = nums.map((v, i) => {
      const x = nums.length === 1 ? 140 : 10 + (i / (nums.length - 1)) * 260;
      const y = 50 - ((v - minV) / range) * 40;
      return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
    }).join(' ');

    return {
      currentValue: this.formatValue(latest),
      trend: `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%`,
      isPositive: deltaPct >= 0,
      subtitle: `across ${nums.length} points`,
      path: pts
    };
  });

  // 22. Chord Nodes
  chordNodes = computed(() => {
    const data = this.processedData();
    const lblKey = this.resolvedLabelKey();
    const palette = this.theme().palette;
    const labels = data.length >= 4
      ? data.slice(0, 4).map(d => String(d[lblKey]).substring(0, 10))
      : ['Kabul', 'Mazar', 'Herat', 'Kandahar'];

    const positions = [
      { cx: 110, cy: 20, lx: 110, ly: 10, anchor: 'middle' },
      { cx: 200, cy: 110, lx: 210, ly: 113, anchor: 'start' },
      { cx: 110, cy: 200, lx: 110, ly: 215, anchor: 'middle' },
      { cx: 20, cy: 110, lx: 10, ly: 113, anchor: 'end' }
    ];

    return positions.map((pos, idx) => ({
      ...pos,
      label: labels[idx] || `Hub ${idx + 1}`,
      color: palette[idx % palette.length]
    }));
  });

  // ==========================================
  // HIGH-PERFORMANCE TURBO CANVAS RENDERING (60 FPS)
  // ==========================================
  drawCanvas(): void {
    if (!this.turboCanvasRef) return;
    const canvas = this.turboCanvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(rect.width || 500, 300);
    const height = Math.max(rect.height || this.viewportHeightPx(), 160);
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.resetTransform();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    this.canvasHoverPoints = [];
    const data = this.processedData();
    if (data.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No Data Available for Turbo Canvas', width / 2, height / 2);
      return;
    }

    const type = this.chartType();
    const padding = { top: 25, bottom: 35, left: 45, right: 25 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    if (this.showGrid()) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = padding.top + (chartH / 4) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(width - padding.right, y);
        ctx.stroke();
      }
    }

    if (type === 'bar' || type === 'column' || type === 'horizontal_bar') {
      this.drawCanvasBar(ctx, data, padding, chartW, chartH);
    } else if (type === 'scatter' || type === 'bubble') {
      this.drawCanvasScatter(ctx, data, padding, chartW, chartH);
    } else {
      this.drawCanvasLine(ctx, data, padding, chartW, chartH);
    }
  }

  private drawCanvasLine(
    ctx: CanvasRenderingContext2D,
    data: any[],
    padding: { top: number; bottom: number; left: number; right: number },
    chartW: number,
    chartH: number
  ): void {
    const yAxisKey = this.resolvedYKey();
    const xAxisKey = this.resolvedXKey();
    const theme = this.theme();

    const values = data.map((d: any) => Number(d[yAxisKey]) || 0);
    const maxVal = Math.max(...values, 10);
    const minVal = 0;
    const range = maxVal - minVal || 1;

    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(this.formatValue(maxVal), padding.left - 8, padding.top + 4);
    ctx.fillText(this.formatValue(maxVal / 2), padding.left - 8, padding.top + chartH / 2 + 4);
    ctx.fillText(this.formatValue(minVal), padding.left - 8, padding.top + chartH + 4);

    const points: Array<{ x: number; y: number; label: string; value: any }> = [];
    const count = data.length;

    for (let i = 0; i < count; i++) {
      const d = data[i];
      const val = Number(d[yAxisKey]) || 0;
      const x = padding.left + (count > 1 ? (i / (count - 1)) * chartW : chartW / 2);
      const y = padding.top + chartH - ((val - minVal) / range) * chartH;
      const label = String(d[xAxisKey] || `Index ${i + 1}`);
      points.push({ x, y, label, value: val });
      this.canvasHoverPoints.push({ x, y, label, value: this.formatValue(val) });
    }

    if (points.length === 0) return;

    const grad = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartH);
    grad.addColorStop(0, `${theme.primary}59`);
    grad.addColorStop(1, `${theme.primary}00`);

    ctx.beginPath();
    ctx.moveTo(points[0].x, padding.top + chartH);
    for (const pt of points) {
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.lineTo(points[points.length - 1].x, padding.top + chartH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    const step = points.length > 80 ? Math.ceil(points.length / 40) : 1;
    for (let i = 0; i < points.length; i += step) {
      const pt = points[i];
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = theme.secondary;
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  private drawCanvasBar(
    ctx: CanvasRenderingContext2D,
    data: any[],
    padding: { top: number; bottom: number; left: number; right: number },
    chartW: number,
    chartH: number
  ): void {
    const yAxisKey = this.resolvedYKey();
    const xAxisKey = this.resolvedXKey();
    const theme = this.theme();

    const values = data.map((d: any) => Number(d[yAxisKey]) || 0);
    const maxVal = Math.max(...values, 1);
    const count = data.length;
    const barSpacing = chartW / Math.max(count, 1);
    const barWidth = Math.max(Math.min(barSpacing * 0.7, 45), 4);

    const grad = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartH);
    grad.addColorStop(0, theme.secondary);
    grad.addColorStop(1, theme.primary);
    ctx.fillStyle = grad;

    for (let i = 0; i < count; i++) {
      const d = data[i];
      const val = Number(d[yAxisKey]) || 0;
      const bH = Math.max((val / maxVal) * chartH, 4);
      const x = padding.left + i * barSpacing + (barSpacing - barWidth) / 2;
      const y = padding.top + chartH - bH;
      const label = String(d[xAxisKey] || `Item ${i + 1}`);

      ctx.beginPath();
      if (typeof (ctx as any).roundRect === 'function') {
        (ctx as any).roundRect(x, y, barWidth, bH, [3, 3, 0, 0]);
      } else {
        ctx.rect(x, y, barWidth, bH);
      }
      ctx.fill();

      this.canvasHoverPoints.push({ x: x + barWidth / 2, y, label, value: this.formatValue(val) });
    }
  }

  private drawCanvasScatter(
    ctx: CanvasRenderingContext2D,
    data: any[],
    padding: { top: number; bottom: number; left: number; right: number },
    chartW: number,
    chartH: number
  ): void {
    const xKey = this.resolvedXKey();
    const yKey = this.resolvedYKey();
    const lblKey = this.resolvedLabelKey();
    const colors = this.theme().palette;
    const xs = data.map((d, i) => Number.isFinite(Number(d[xKey])) ? Number(d[xKey]) : i + 1);
    const ys = data.map(d => Number(d[yKey]) || 0);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const yMin = Math.min(0, ...ys);
    const yMax = Math.max(...ys, 10);

    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      const rawX = Number.isFinite(Number(d[xKey])) ? Number(d[xKey]) : i + 1;
      const rawY = Number(d[yKey]) || 0;
      const x = padding.left + ((rawX - xMin) / (xMax - xMin || 1)) * chartW;
      const y = padding.top + chartH - ((rawY - yMin) / (yMax - yMin || 1)) * chartH;
      const label = String(d[lblKey] || `Point ${i + 1}`);
      const val = `${xKey}: ${this.formatNumber(rawX)} | ${yKey}: ${this.formatValue(rawY)}`;

      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fill();

      this.canvasHoverPoints.push({ x, y, label, value: val });
    }
  }

  onCanvasMouseMove(event: MouseEvent): void {
    if (!this.turboCanvasRef || this.canvasHoverPoints.length === 0) return;
    const canvas = this.turboCanvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;

    let nearest: { x: number; y: number; label: string; value: any } | null = null;
    let minDistance = 28;

    for (const pt of this.canvasHoverPoints) {
      const dist = Math.hypot(pt.x - mouseX, pt.y - mouseY);
      if (dist < minDistance) {
        minDistance = dist;
        nearest = pt;
      }
    }

    if (nearest) {
      this.setTooltip(nearest.label, nearest.value, nearest.x, nearest.y);
    } else {
      this.clearTooltip();
    }
  }

  onCanvasClick(event: MouseEvent): void {
    if (!this.turboCanvasRef || this.canvasHoverPoints.length === 0) return;
    const canvas = this.turboCanvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;

    for (const pt of this.canvasHoverPoints) {
      if (Math.hypot(pt.x - mouseX, pt.y - mouseY) < 28) {
        this.triggerClick(pt.label);
        break;
      }
    }
  }

  triggerClick(category: string): void {
    const clickEvent = this.events().find(e => e.event === 'click');
    if (clickEvent && clickEvent.action) {
      this.actionService.handleAction(clickEvent.action, category);
    }
  }
}

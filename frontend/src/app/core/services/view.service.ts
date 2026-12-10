import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, retry, tap } from 'rxjs';

export type ViewStatus = 'DRAFT' | 'SAVED';

export interface AnalyticsView {
  id?: number;
  name: string;
  description?: string;
  queryText: string;
  queryType: string;
  sourceType: 'AI_COPILOT' | 'DATAHUB' | 'CANVAS' | string;
  connectionId?: number | null;
  connectionName?: string;
  databaseName?: string;
  engineType?: string;
  chartType?: string;
  widgetConfig?: string;
  status: ViewStatus;
  tenantId?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

@Injectable({
  providedIn: 'root'
})
export class ViewService {
  private http = inject(HttpClient);
  private baseUrl = 'http://localhost:8080/api/views';

  views = signal<AnalyticsView[]>([]);
  loading = signal<boolean>(false);

  draftCount = computed(() => this.views().filter(v => v.status === 'DRAFT').length);
  savedCount = computed(() => this.views().filter(v => v.status === 'SAVED').length);

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token');
    const tenantId = localStorage.getItem('tenantId') || 'tenant_1';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Tenant-ID': tenantId
    };
    if (token && token !== 'null' && token !== 'undefined') {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return new HttpHeaders(headers);
  }

  reset(): void {
    this.views.set([]);
  }

  loadViews(status?: string, search?: string): void {
    this.loading.set(true);
    let params = new HttpParams();
    if (status && status !== 'ALL') params = params.set('status', status);
    if (search && search.trim()) params = params.set('search', search.trim());

    this.http.get<AnalyticsView[]>(this.baseUrl, { headers: this.getHeaders(), params })
      .pipe(retry({ count: 2, delay: 1000 }))
      .subscribe({
        next: (list) => {
          this.views.set(list || []);
          this.loading.set(false);
        },
        error: (err) => {
          console.warn('Failed to load views:', err);
          this.loading.set(false);
        }
      });
  }

  createView(payload: Partial<AnalyticsView>): Observable<AnalyticsView> {
    return this.http.post<AnalyticsView>(this.baseUrl, payload, { headers: this.getHeaders() }).pipe(
      tap(created => {
        this.views.update(list => [created, ...list]);
      })
    );
  }

  updateView(id: number, payload: Partial<AnalyticsView>): Observable<AnalyticsView> {
    return this.http.put<AnalyticsView>(`${this.baseUrl}/${id}`, payload, { headers: this.getHeaders() }).pipe(
      tap(updated => {
        this.views.update(list => list.map(v => v.id === updated.id ? updated : v));
      })
    );
  }

  publishView(id: number): Observable<AnalyticsView> {
    return this.http.patch<AnalyticsView>(`${this.baseUrl}/${id}/publish`, {}, { headers: this.getHeaders() }).pipe(
      tap(updated => {
        this.views.update(list => list.map(v => v.id === updated.id ? updated : v));
      })
    );
  }

  deleteView(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/${id}`, { headers: this.getHeaders() }).pipe(
      tap(() => {
        this.views.update(list => list.filter(v => v.id !== id));
      })
    );
  }
}

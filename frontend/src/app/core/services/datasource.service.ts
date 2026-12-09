import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, retry, tap } from 'rxjs';

export type EngineType =
  | 'POSTGRESQL'
  | 'MYSQL'
  | 'MSSQL'
  | 'MONGODB'
  | 'HIVE'
  | 'TRINO'
  | 'IMPALA'
  | 'SPARK_SQL'
  | 'CLICKHOUSE'
  | 'ELASTICSEARCH'
  | 'GENERIC_JDBC';

export interface EngineDescriptor {
  id: EngineType;
  displayName: string;
  defaultPort: number;
  queryLanguage: string;
  category: string;
  sampleQuery: string;
  extraParamKeys: string[];
  supportsSchemas: boolean;
  supportsIndexes: boolean;
}

export interface DataSourceConfig {
  id?: number;
  name: string;
  dbType: EngineType;
  host: string;
  port: number;
  databaseName: string;
  username: string;
  password?: string;
  hasPassword?: boolean;
  jdbcUrl?: string;
  tenantId?: string;
  isDefault?: boolean;
  readOnly?: boolean;
  sslEnabled?: boolean;
  extraParams?: string;
  engineVersion?: string;
  lastTestedAt?: string;
  status?: 'CONNECTED' | 'FAILED' | 'DISCONNECTED';
  createdAt?: string;
  updatedAt?: string;
}

export interface TableColumnMetadata {
  name: string;
  type: string;
}

export interface DiscoveredTable {
  tableName: string;
  tableType: string;
  columns: TableColumnMetadata[];
}

export interface DbTestResult {
  success: boolean;
  message: string;
  dbInfo?: string;
  pingMs?: number;
}

@Injectable({
  providedIn: 'root'
})
export class DatasourceService {
  private http = inject(HttpClient);
  private baseUrl = 'http://localhost:8080/api/datasources';

  dataSources = signal<DataSourceConfig[]>([]);
  activeDataSource = signal<DataSourceConfig | null>(null);
  discoveredTables = signal<DiscoveredTable[]>([]);
  supportedEngines = signal<EngineDescriptor[]>([]);
  isLoading = signal<boolean>(false);
  isTesting = signal<boolean>(false);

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
    this.dataSources.set([]);
    this.activeDataSource.set(null);
    this.discoveredTables.set([]);
  }

  fetchEngines(): Observable<EngineDescriptor[]> {
    return this.http.get<EngineDescriptor[]>(`${this.baseUrl}/engines`, { headers: this.getHeaders() }).pipe(
      tap(engines => this.supportedEngines.set(engines))
    );
  }

  fetchDataSources(): Observable<DataSourceConfig[]> {
    this.isLoading.set(true);
    return this.http.get<DataSourceConfig[]>(this.baseUrl, { headers: this.getHeaders() }).pipe(
      retry({ count: 3, delay: 1500 }),
      tap({
        next: (res) => {
          this.dataSources.set(res);
          this.isLoading.set(false);
          const currentActive = this.activeDataSource();
          const stillExists = currentActive ? res.find(d => d.id === currentActive.id) : undefined;
          if (stillExists) {
            this.activeDataSource.set(stillExists);
          } else if (res.length > 0) {
            this.activeDataSource.set(res[0]);
            this.fetchTables(res[0].id!).subscribe({ error: () => {} });
          } else {
            this.activeDataSource.set(null);
            this.discoveredTables.set([]);
          }
        },
        error: () => this.isLoading.set(false)
      })
    );
  }

  testConnection(config: Partial<DataSourceConfig>): Observable<DbTestResult> {
    this.isTesting.set(true);
    return this.http.post<DbTestResult>(`${this.baseUrl}/test`, config, { headers: this.getHeaders() }).pipe(
      tap({
        next: () => this.isTesting.set(false),
        error: () => this.isTesting.set(false)
      })
    );
  }

  saveDataSource(config: Partial<DataSourceConfig>): Observable<DataSourceConfig> {
    this.isLoading.set(true);
    return this.http.post<DataSourceConfig>(this.baseUrl, config, { headers: this.getHeaders() }).pipe(
      tap({
        next: (saved) => {
          this.isLoading.set(false);
          this.upsertLocal(saved);
        },
        error: () => this.isLoading.set(false)
      })
    );
  }

  updateDataSource(id: number, config: Partial<DataSourceConfig>): Observable<DataSourceConfig> {
    this.isLoading.set(true);
    return this.http.put<DataSourceConfig>(`${this.baseUrl}/${id}`, config, { headers: this.getHeaders() }).pipe(
      tap({
        next: (updated) => {
          this.isLoading.set(false);
          this.upsertLocal(updated);
        },
        error: () => this.isLoading.set(false)
      })
    );
  }

  private upsertLocal(saved: DataSourceConfig) {
    this.dataSources.update(list => {
      const idx = list.findIndex(d => d.id === saved.id);
      if (idx >= 0) {
        const updated = [...list];
        updated[idx] = saved;
        return updated;
      }
      return [saved, ...list];
    });
    this.activeDataSource.set(saved);
    if (saved.id) {
      this.fetchTables(saved.id).subscribe({ error: () => {} });
    }
  }

  deleteDataSource(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/${id}`, { headers: this.getHeaders() }).pipe(
      tap(() => {
        this.dataSources.update(list => list.filter(d => d.id !== id));
        if (this.activeDataSource()?.id === id) {
          const next = this.dataSources().length > 0 ? this.dataSources()[0] : null;
          this.activeDataSource.set(next);
          if (next?.id) {
            this.fetchTables(next.id).subscribe({ error: () => {} });
          } else {
            this.discoveredTables.set([]);
          }
        }
      })
    );
  }

  fetchTables(dataSourceId: number): Observable<DiscoveredTable[]> {
    this.isLoading.set(true);
    return this.http.get<DiscoveredTable[]>(`${this.baseUrl}/${dataSourceId}/tables`, { headers: this.getHeaders() }).pipe(
      tap({
        next: (tables) => {
          this.discoveredTables.set(tables);
          this.isLoading.set(false);
        },
        error: () => this.isLoading.set(false)
      })
    );
  }

  executeQuery(dataSourceId: number, sql: string, maxRows = 100): Observable<any> {
    return this.http.post(`${this.baseUrl}/${dataSourceId}/query`, { sql, maxRows }, { headers: this.getHeaders() });
  }

  syncTableToOlap(dataSourceId: number, tableName: string, limit = 5000): Observable<any> {
    return this.http.post(`${this.baseUrl}/${dataSourceId}/sync`, { tableName, limit }, { headers: this.getHeaders() });
  }
}

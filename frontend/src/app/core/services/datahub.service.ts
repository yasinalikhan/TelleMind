import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, tap, catchError, of } from 'rxjs';
import { EngineType } from './datasource.service';

export interface DatabaseInfo {
  name: string;
  engine: string;
  active: boolean;
}

export interface TableSummary {
  tableName: string;
  tableType: string; // TABLE, VIEW, COLLECTION, INDEX
  schemaName?: string;
  rowCount?: number | null;
}

export interface ColumnSchema {
  name: string;
  dataType: string;
  primaryKey: boolean;
  nullable: boolean;
  defaultValue?: string | null;
  comment?: string | null;
}

export interface IndexInfo {
  indexName: string;
  unique: boolean;
  columns: string[];
  type: string;
}

export interface TableSchemaDetail {
  databaseName: string;
  tableName: string;
  tableType: string;
  rowCount?: number | null;
  columns: ColumnSchema[];
  indexes: IndexInfo[];
  sampleQuery: string;
}

export interface QueryExecutionResult {
  executionId: string;
  engineType: string;
  queryLanguage: string;
  databaseName: string;
  columns: string[];
  rows: Record<string, any>[];
  rowCount: number;
  totalRows: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  durationMs: number;
}

export interface QueryHistoryEntry {
  id: number;
  tenantId: string;
  username: string;
  connectionId?: number;
  connectionName?: string;
  engineType: string;
  databaseName?: string;
  queryText: string;
  status: 'SUCCESS' | 'FAILED' | 'CANCELLED';
  durationMs: number;
  rowCount: number;
  errorMessage?: string;
  executedAt: string;
}

export interface QueryValidationResult {
  valid: boolean;
  message: string;
  queryLanguage?: string;
  readOnly?: boolean;
}

export interface EngineDialect {
  id: EngineType;
  label: string;
  icon: string;
  defaultPort: number;
  language: 'SQL' | 'MONGODB' | 'ELASTICSEARCH';
  keywords: string[];
  functions: string[];
  operators: string[];
  sampleQuery: string;
  extraParamKeys: string[];
}

export const ENGINE_DIALECTS: Record<string, EngineDialect> = {
  POSTGRESQL: {
    id: 'POSTGRESQL',
    label: 'PostgreSQL',
    icon: '🐘',
    defaultPort: 5432,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'RIGHT JOIN', 'FULL OUTER JOIN', 'WITH', 'AS', 'ON', 'AND', 'OR', 'NOT', 'IN', 'ILIKE', 'LIKE', 'BETWEEN', 'IS NULL', 'IS NOT NULL', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'UNION ALL', 'EXPLAIN', 'SHOW'],
    functions: ['COUNT(*)', 'SUM()', 'AVG()', 'MIN()', 'MAX()', 'COALESCE()', 'DATE_TRUNC()', 'TO_CHAR()', 'EXTRACT()', 'STRING_AGG()', 'ROW_NUMBER()', 'RANK()', 'JSONB_EXTRACT_PATH_TEXT()', 'ROUND()', 'NOW()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'ILIKE', 'IN', 'BETWEEN', 'IS NULL', 'IS NOT NULL'],
    sampleQuery: 'SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = \'public\' LIMIT 50;',
    extraParamKeys: ['sslmode', 'currentSchema', 'connectTimeout']
  },
  MYSQL: {
    id: 'MYSQL',
    label: 'MySQL',
    icon: '🐬',
    defaultPort: 3306,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'RIGHT JOIN', 'AS', 'ON', 'AND', 'OR', 'NOT', 'IN', 'LIKE', 'BETWEEN', 'IS NULL', 'IS NOT NULL', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'SHOW TABLES', 'DESCRIBE', 'EXPLAIN'],
    functions: ['COUNT(*)', 'SUM()', 'AVG()', 'MIN()', 'MAX()', 'IFNULL()', 'DATE_FORMAT()', 'NOW()', 'CONCAT()', 'GROUP_CONCAT()', 'JSON_EXTRACT()', 'ROUND()', 'DATEDIFF()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'REGEXP', 'IN', 'BETWEEN', 'IS NULL'],
    sampleQuery: 'SHOW TABLES;',
    extraParamKeys: ['useSSL', 'serverTimezone', 'allowPublicKeyRetrieval']
  },
  MSSQL: {
    id: 'MSSQL',
    label: 'SQL Server',
    icon: '🪟',
    defaultPort: 1433,
    language: 'SQL',
    keywords: ['SELECT', 'TOP', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'OFFSET', 'FETCH NEXT', 'ROWS ONLY', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'WITH', 'AS', 'ON', 'AND', 'OR', 'NOT', 'IN', 'LIKE', 'BETWEEN', 'IS NULL', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END'],
    functions: ['COUNT(*)', 'SUM()', 'AVG()', 'MIN()', 'MAX()', 'ISNULL()', 'COALESCE()', 'DATEADD()', 'DATEDIFF()', 'GETDATE()', 'CAST()', 'CONVERT()', 'ROW_NUMBER()', 'STRING_AGG()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'IN', 'BETWEEN', 'IS NULL'],
    sampleQuery: 'SELECT TOP 50 TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES;',
    extraParamKeys: ['encrypt', 'trustServerCertificate', 'instanceName']
  },
  MONGODB: {
    id: 'MONGODB',
    label: 'MongoDB',
    icon: '🍃',
    defaultPort: 27017,
    language: 'MONGODB',
    keywords: ['db.', '.find(', '.aggregate([', '.countDocuments(', '.sort(', '.limit(', '.skip(', '$match', '$group', '$project', '$sort', '$limit', '$skip', '$unwind', '$lookup', '$addFields', '$count', '$sum', '$avg', '$min', '$max', '$first', '$last', '$push', '$in', '$nin', '$eq', '$ne', '$gt', '$gte', '$lt', '$lte', '$and', '$or', '$regex', '$exists'],
    functions: ['db.collection.find({})', 'db.collection.aggregate([])', 'db.collection.countDocuments({})', '$sum', '$avg', '$min', '$max', '$size', '$dateToString'],
    operators: ['$eq', '$ne', '$gt', '$gte', '$lt', '$lte', '$in', '$nin', '$regex', '$exists', '$and', '$or'],
    sampleQuery: 'db.subscribers.find({}).limit(50)',
    extraParamKeys: ['authSource', 'replicaSet', 'tls']
  },
  HIVE: {
    id: 'HIVE',
    label: 'Apache Hive',
    icon: '🐝',
    defaultPort: 10000,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'SORT BY', 'DISTRIBUTE BY', 'CLUSTER BY', 'LIMIT', 'JOIN', 'LEFT OUTER JOIN', 'LATERAL VIEW', 'EXPLODE', 'WITH', 'AS', 'AND', 'OR', 'IN', 'RLIKE', 'SHOW TABLES', 'DESCRIBE', 'EXPLAIN'],
    functions: ['COUNT(*)', 'SUM()', 'AVG()', 'COLLECT_SET()', 'COLLECT_LIST()', 'FROM_UNIXTIME()', 'UNIX_TIMESTAMP()', 'GET_JSON_OBJECT()', 'NVL()', 'SPLIT()', 'SIZE()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'RLIKE', 'IN', 'BETWEEN', 'IS NULL'],
    sampleQuery: 'SHOW TABLES;',
    extraParamKeys: ['transportMode', 'httpPath', 'principal']
  },
  TRINO: {
    id: 'TRINO',
    label: 'Trino',
    icon: '⚡',
    defaultPort: 8080,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'LEFT JOIN', 'CROSS JOIN UNNEST', 'WITH', 'AS', 'AND', 'OR', 'IN', 'LIKE', 'BETWEEN', 'SHOW CATALOGS', 'SHOW SCHEMAS', 'SHOW TABLES', 'DESCRIBE', 'EXPLAIN'],
    functions: ['COUNT(*)', 'APPROX_DISTINCT()', 'APPROX_PERCENTILE()', 'DATE_TRUNC()', 'DATE_DIFF()', 'JSON_EXTRACT_SCALAR()', 'ARRAY_AGG()', 'TRY_CAST()', 'COALESCE()', 'ROW_NUMBER()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'IN', 'BETWEEN', 'IS DISTINCT FROM'],
    sampleQuery: 'SHOW SCHEMAS;',
    extraParamKeys: ['catalog', 'schema', 'SSL']
  },
  IMPALA: {
    id: 'IMPALA',
    label: 'Apache Impala',
    icon: '🦌',
    defaultPort: 21050,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'WITH', 'AS', 'AND', 'OR', 'IN', 'LIKE', 'SHOW DATABASES', 'SHOW TABLES', 'DESCRIBE', 'EXPLAIN'],
    functions: ['COUNT(*)', 'NDV()', 'SUM()', 'AVG()', 'TRUNC()', 'FROM_TIMESTAMP()', 'STRLEFT()', 'ZEROIFNULL()', 'COALESCE()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'REGEXP', 'IN', 'BETWEEN'],
    sampleQuery: 'SHOW TABLES;',
    extraParamKeys: ['AuthMech', 'SSL']
  },
  SPARK_SQL: {
    id: 'SPARK_SQL',
    label: 'Spark SQL',
    icon: '✨',
    defaultPort: 10001,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'JOIN', 'LEFT JOIN', 'LATERAL VIEW EXPLODE', 'WITH', 'AS', 'AND', 'OR', 'IN', 'RLIKE', 'SHOW DATABASES', 'SHOW TABLES', 'DESCRIBE', 'EXPLAIN'],
    functions: ['COUNT(*)', 'APPROX_COUNT_DISTINCT()', 'SUM()', 'AVG()', 'COLLECT_LIST()', 'EXPLODE()', 'FROM_JSON()', 'TO_DATE()', 'DATE_TRUNC()', 'WINDOW()', 'ROW_NUMBER()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'RLIKE', 'IN', 'BETWEEN'],
    sampleQuery: 'SHOW TABLES;',
    extraParamKeys: ['transportMode', 'httpPath']
  },
  CLICKHOUSE: {
    id: 'CLICKHOUSE',
    label: 'ClickHouse',
    icon: '🟡',
    defaultPort: 8123,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'PREWHERE', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'GLOBAL IN', 'WITH', 'AS', 'AND', 'OR', 'IN', 'ILIKE', 'SHOW DATABASES', 'SHOW TABLES', 'DESCRIBE TABLE', 'EXPLAIN', 'FORMAT'],
    functions: ['count()', 'uniqExact()', 'uniq()', 'sum()', 'avg()', 'quantile()', 'toStartOfHour()', 'toStartOfDay()', 'toYYYYMM()', 'arrayJoin()', 'JSONExtractString()', 'multiIf()'],
    operators: ['=', '!=', '>', '<', '>=', '<=', 'LIKE', 'ILIKE', 'IN', 'GLOBAL IN', 'BETWEEN'],
    sampleQuery: 'SELECT database, name, engine, total_rows FROM system.tables LIMIT 50;',
    extraParamKeys: ['compress', 'max_execution_time']
  },
  ELASTICSEARCH: {
    id: 'ELASTICSEARCH',
    label: 'Elasticsearch',
    icon: '🔍',
    defaultPort: 9200,
    language: 'ELASTICSEARCH',
    keywords: ['query', 'match_all', 'match', 'term', 'terms', 'bool', 'must', 'filter', 'should', 'must_not', 'range', 'aggs', 'sort', 'size', 'from', '_source', 'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'LIMIT'],
    functions: ['avg', 'sum', 'min', 'max', 'terms', 'date_histogram', 'cardinality', 'HISTOGRAM()', 'COUNT(*)'],
    operators: ['gte', 'gt', 'lte', 'lt', 'eq', 'LIKE', 'IN'],
    sampleQuery: '{\n  "query": { "match_all": {} },\n  "size": 50\n}',
    extraParamKeys: ['apiKey', 'indexPattern', 'useSqlEndpoint']
  },
  GENERIC_JDBC: {
    id: 'GENERIC_JDBC',
    label: 'Generic JDBC',
    icon: '🔌',
    defaultPort: 5432,
    language: 'SQL',
    keywords: ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'WITH', 'AS', 'ON', 'AND', 'OR', 'NOT', 'IN', 'LIKE', 'BETWEEN', 'IS NULL', 'DISTINCT'],
    functions: ['COUNT(*)', 'SUM()', 'AVG()', 'MIN()', 'MAX()', 'COALESCE()', 'ROUND()'],
    operators: ['=', '!=', '<>', '>', '<', '>=', '<=', 'LIKE', 'IN', 'BETWEEN', 'IS NULL'],
    sampleQuery: 'SELECT 1;',
    extraParamKeys: ['driverClassName']
  }
};

@Injectable({
  providedIn: 'root'
})
export class DataHubService {
  private http = inject(HttpClient);
  private baseUrl = 'http://localhost:8080/api/datahub';

  history = signal<QueryHistoryEntry[]>([]);
  loadingHistory = signal<boolean>(false);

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

  getDialect(dbType?: string): EngineDialect {
    const key = (dbType || 'POSTGRESQL').toUpperCase();
    return ENGINE_DIALECTS[key] || ENGINE_DIALECTS['GENERIC_JDBC'];
  }

  getAllDialects(): EngineDialect[] {
    return Object.values(ENGINE_DIALECTS);
  }

  listDatabases(connectionId: number): Observable<DatabaseInfo[]> {
    return this.http.get<DatabaseInfo[]>(`${this.baseUrl}/${connectionId}/databases`, { headers: this.getHeaders() });
  }

  listTables(connectionId: number, database?: string): Observable<TableSummary[]> {
    let params = new HttpParams();
    if (database) params = params.set('database', database);
    return this.http.get<TableSummary[]>(`${this.baseUrl}/${connectionId}/tables`, {
      headers: this.getHeaders(),
      params
    });
  }

  describeTable(connectionId: number, database: string | undefined, table: string): Observable<TableSchemaDetail> {
    let params = new HttpParams().set('table', table);
    if (database) params = params.set('database', database);
    return this.http.get<TableSchemaDetail>(`${this.baseUrl}/${connectionId}/structure`, {
      headers: this.getHeaders(),
      params
    });
  }

  previewTable(connectionId: number, database: string | undefined, table: string, page = 0, pageSize = 50): Observable<QueryExecutionResult> {
    let params = new HttpParams()
      .set('table', table)
      .set('page', page.toString())
      .set('pageSize', pageSize.toString());
    if (database) params = params.set('database', database);
    return this.http.get<QueryExecutionResult>(`${this.baseUrl}/${connectionId}/preview`, {
      headers: this.getHeaders(),
      params
    });
  }

  validateQuery(connectionId: number, query: string): Observable<QueryValidationResult> {
    return this.http.post<QueryValidationResult>(
      `${this.baseUrl}/${connectionId}/validate`,
      { query },
      { headers: this.getHeaders() }
    );
  }

  executeQuery(
    connectionId: number,
    database: string | undefined,
    query: string,
    page = 0,
    pageSize = 100,
    executionId?: string
  ): Observable<QueryExecutionResult> {
    return this.http.post<QueryExecutionResult>(
      `${this.baseUrl}/${connectionId}/query`,
      { database, query, page, pageSize, executionId },
      { headers: this.getHeaders() }
    );
  }

  stopQuery(executionId: string): Observable<any> {
    return this.http.post(`${this.baseUrl}/query/${executionId}/stop`, {}, { headers: this.getHeaders() });
  }

  exportResults(
    connectionId: number,
    database: string | undefined,
    query: string,
    format: 'CSV' | 'XLSX' | 'JSON' | 'PDF',
    scope: 'ALL' | 'PAGE' | 'SELECTED',
    columns: string[],
    rows: Record<string, any>[]
  ): Observable<Blob> {
    return this.http.post(
      `${this.baseUrl}/${connectionId}/export`,
      { database, query, format, scope, columns, rows },
      { headers: this.getHeaders(), responseType: 'blob' }
    );
  }

  loadHistory(connectionId?: number, status?: string, search?: string): Observable<QueryHistoryEntry[]> {
    this.loadingHistory.set(true);
    let params = new HttpParams();
    if (connectionId) params = params.set('connectionId', connectionId.toString());
    if (status && status !== 'ALL') params = params.set('status', status);
    if (search) params = params.set('search', search);

    return this.http.get<QueryHistoryEntry[]>(`${this.baseUrl}/history`, {
      headers: this.getHeaders(),
      params
    }).pipe(
      catchError(() => of([])),
      tap(list => {
        this.history.set(list);
        this.loadingHistory.set(false);
      })
    );
  }

  deleteHistoryItem(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/history/${id}`, { headers: this.getHeaders() }).pipe(
      tap(() => this.history.update(list => list.filter(h => h.id !== id)))
    );
  }

  clearHistory(): Observable<any> {
    return this.http.delete(`${this.baseUrl}/history`, { headers: this.getHeaders() }).pipe(
      tap(() => this.history.set([]))
    );
  }

  formatQuery(text: string, language: 'SQL' | 'MONGODB' | 'ELASTICSEARCH'): string {
    const trimmed = text.trim();
    if (!trimmed) return text;

    if (language === 'ELASTICSEARCH' && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return text;
      }
    }

    if (language === 'MONGODB') {
      return trimmed
        .replace(/\.\s*(find|aggregate|countDocuments|sort|limit|skip)\s*\(/g, '\n  .$1(')
        .trim();
    }

    let formatted = trimmed.replace(/\s+/g, ' ');
    const majorClauses = [
      'SELECT', 'FROM', 'LEFT OUTER JOIN', 'RIGHT OUTER JOIN', 'FULL OUTER JOIN',
      'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'CROSS JOIN', 'JOIN',
      'PREWHERE', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET', 'UNION ALL', 'UNION'
    ];
    for (const kw of majorClauses) {
      const regex = new RegExp(`\\s*\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'gi');
      formatted = formatted.replace(regex, `\n${kw}`);
    }
    return formatted.replace(/^\n+/, '').replace(/[ \t]+\n/g, '\n').trim();
  }
}

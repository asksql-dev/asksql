export interface AskSQLResponse {
  success: boolean;
  question: string;
  sql: string | null;
  explanation: string | null;
  rows: Record<string, unknown>[];
  columns: Array<{ name: string; type: string }>;
  rowCount: number;
  truncated: boolean;
  executionTimeMs: number;
  totalTimeMs: number;
  retries: number;
  tokenUsage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
  connector?: string;
  error?: string;
}

export interface ConnectorInfo {
  code: string;
  name: string;
  description: string;
  schemas: string[];
}

export interface AuthInfo {
  authMode: "none" | "proxy";
  userId?: string;
  userName?: string;
  role: string;
  isAdmin: boolean;
}

export interface QueryHistoryItem {
  id: string;
  question: string;
  success: boolean;
  rowCount: number | null;
  totalTimeMs: number | null;
  connector: string;
  createdAt: string;
}

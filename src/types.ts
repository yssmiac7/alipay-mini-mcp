/** 构建结果 */
export interface BuildResult {
  success: boolean;
  duration: number | null;
  timestamp: string | null;
  output: string;
  errors: string[];
  env: "dev" | "prod";
}

/** 目录树节点 */
export interface TreeNode {
  name: string;
  type: "file" | "directory";
  path: string;
  children?: TreeNode[];
  size?: number;
}

/** 页面信息 */
export interface PageInfo {
  name: string;
  path: string;
  isSubPackage: boolean;
  subPackageRoot?: string;
}

/** API 端点 */
export interface ApiEndpoint {
  method: string;
  url: string;
  baseUrl: string;
  sourceFile: string;
  lineNumber: number;
}

/** 代码问题 */
export interface Issue {
  severity: "warning" | "error";
  message: string;
  file: string;
  line: number;
  type: "console" | "ts-error" | "deprecated";
}

/** 代码搜索结果 */
export interface SearchMatch {
  file: string;
  line: number;
  match: string;
  context: string;
}

/** 日志条目 */
export interface LogEntry {
  id: string;
  timestamp: string;
  level: "DEBUG" | "INFO" | "WARN" | "ERROR";
  message: string;
  requestId?: string;
  sessionId: string;
  batchId: number;
}

/** 日志批次（小程序端发送的格式） */
export interface LogBatch {
  sessionId: string;
  appVersion: string;
  logs: Omit<LogEntry, "sessionId" | "batchId">[];
  batchId: number;
  timestamp: number;
}

/** 日志统计 */
export interface LogStats {
  totalLogs: number;
  totalBatches: number;
  activeSessions: number;
  startTime: number | null;
}

/** 项目配置快照 */
export interface ProjectConfig {
  projectType: "taro" | "native-alipay";
  taroVersion?: string;
  pages: number;
  subPackages?: string[];
  apiCount: number;
  appEnv: string;
}

/** init 锁文件结构 */
export interface InitLock {
  version: string;
  createdAt: string;
  filesCreated: string[];
  filesModified: Array<{
    path: string;
    backup?: string; // 原始文件内容，uninit 时直接还原
  }>;
}

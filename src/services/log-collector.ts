import { createServer, Server, IncomingMessage, ServerResponse } from "http";
import { appendFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "fs";
import { join } from "path";
import type { LogEntry, LogBatch, LogStats } from "../types.js";

const MAX_AGE_DAYS = 7;
const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

class LogBuffer {
  private entries: LogEntry[] = [];
  private maxSize: number;

  constructor(maxSize = 5000) {
    this.maxSize = maxSize;
  }

  push(entry: LogEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.maxSize) {
      this.entries.splice(0, this.entries.length - this.maxSize);
    }
  }

  get(): LogEntry[] {
    return [...this.entries];
  }

  clear(): number {
    const count = this.entries.length;
    this.entries = [];
    return count;
  }

  get size(): number {
    return this.entries.length;
  }
}

const MAX_WRITE_BUFFER = 10000;

export class LogCollector {
  private server: Server | null = null;
  private buffer: LogBuffer;
  private startTime: number | null = null;
  private totalBatches = 0;
  private sessions = new Map<string, { lastSeen: number; logCount: number }>();
  private logsDir: string;
  private writeBuffer: string[] = [];
  private writeTimer: ReturnType<typeof setInterval> | null = null;
  private actualPort: number | null = null;

  constructor(logsDir: string, bufferLimit = 5000) {
    this.buffer = new LogBuffer(bufferLimit);
    this.logsDir = logsDir;
    if (!existsSync(logsDir)) {
      mkdirSync(logsDir, { recursive: true });
    }
  }

  /** 启动 HTTP 收集服务器 */
  async start(port: number): Promise<void> {
    if (this.server) {
      throw new Error("Log collector is already running");
    }

    // 清理 7 天前的日志文件
    this.cleanOldLogs();

    return new Promise((resolve, reject) => {
      this.server = createServer((req, res) => this.handleRequest(req, res));
      this.server.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE") {
          reject(new Error(`Port ${port} is already in use`));
        } else {
          reject(err);
        }
      });
      this.server.listen(port, () => {
        this.actualPort = port;
        this.startTime = Date.now();
        this.writeTimer = setInterval(() => this.flushToDisk(), 5000);
        resolve();
      });
    });
  }

  /** 停止服务器 */
  async stop(): Promise<LogStats> {
    return new Promise((resolve) => {
      if (this.writeTimer) {
        clearInterval(this.writeTimer);
        this.writeTimer = null;
      }
      this.flushToDisk();
      if (!this.server) {
        resolve(this.getStats());
        return;
      }
      this.server.close(() => {
        this.server = null;
        resolve(this.getStats());
      });
    });
  }

  getStats(): LogStats {
    return {
      totalLogs: this.buffer.size,
      totalBatches: this.totalBatches,
      activeSessions: this.sessions.size,
      startTime: this.startTime,
    };
  }

  getLogs(filter?: {
    level?: string;
    since?: string;
    limit?: number;
  }): LogEntry[] {
    let result = this.buffer.get();

    if (filter?.level) {
      const lvl = filter.level.toUpperCase();
      result = result.filter((e) => e.level === lvl);
    }
    if (filter?.since) {
      const since = new Date(filter.since).getTime();
      result = result.filter((e) => new Date(e.timestamp).getTime() >= since);
    }
    if (filter?.limit && filter.limit > 0) {
      result = result.slice(-filter.limit);
    }
    return result;
  }

  clearLogs(): number {
    return this.buffer.clear();
  }

  getPort(): number | null {
    return this.actualPort;
  }

  isRunning(): boolean {
    return this.server !== null;
  }

  /** 清理超过 7 天的日志文件 */
  private cleanOldLogs(): void {
    const cutoff = Date.now() - MAX_AGE_MS;
    try {
      const files = readdirSync(this.logsDir);
      for (const file of files) {
        if (!file.endsWith(".jsonl")) continue;
        const filePath = join(this.logsDir, file);
        const stat = statSync(filePath);
        if (stat.mtimeMs < cutoff) {
          unlinkSync(filePath);
          console.error(`[LogCollector] Removed old log: ${file}`);
        }
      }
    } catch { /* 目录不存在或权限问题，静默跳过 */ }
  }

  /** 将缓冲的日志行写入磁盘 */
  private flushToDisk(): void {
    if (this.writeBuffer.length === 0) return;
    const lines = this.writeBuffer.splice(0);
    const date = new Date().toISOString().slice(0, 10);
    const filePath = join(this.logsDir, `${date}.jsonl`);
    try {
      appendFileSync(filePath, lines.join("\n") + "\n", "utf-8");
    } catch (err) {
      console.error("[LogCollector] Write error:", err);
      // 放回队列但不超出上限
      if (this.writeBuffer.length + lines.length <= MAX_WRITE_BUFFER) {
        this.writeBuffer.unshift(...lines);
      }
    }
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse): void {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && req.url === "/api/v1/health") {
      this.handleHealth(res);
    } else if (req.method === "POST" && req.url === "/api/v1/logs") {
      this.handleLogBatch(req, res);
    } else {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
    }
  }

  private handleHealth(res: ServerResponse): void {
    const stats = this.getStats();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "running",
        totalLogs: stats.totalLogs,
        totalBatches: stats.totalBatches,
        activeSessions: stats.activeSessions,
        uptime: this.startTime ? Math.floor((Date.now() - this.startTime) / 1000) : 0,
        startTime: this.startTime ? new Date(this.startTime).toISOString() : null,
        logsDir: this.logsDir,
      })
    );
  }

  private handleLogBatch(req: IncomingMessage, res: ServerResponse): void {
    let body = "";
    let bodySize = 0;
    const MAX_BODY = 1024 * 1024; // 1MB limit
    req.on("data", (chunk: Buffer) => {
      if (bodySize < MAX_BODY) {
        body += chunk.toString();
        bodySize += chunk.length;
      }
    });
    req.on("end", () => {
      try {
        const batch: LogBatch = JSON.parse(body);

        if (!batch.sessionId) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ accepted: 0, status: "error", error: "missing sessionId" }));
          return;
        }
        if (!Array.isArray(batch.logs)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ accepted: 0, status: "error", error: "missing logs array" }));
          return;
        }

        const serverTime = Date.now();
        for (const log of batch.logs) {
          const entry: LogEntry = {
            id: `${serverTime}_${Math.random().toString(36).slice(2, 8)}`,
            timestamp: log.timestamp || new Date().toISOString(),
            level: log.level || "INFO",
            message: log.message || "",
            requestId: log.requestId,
            sessionId: batch.sessionId,
            batchId: batch.batchId || 0,
          };
          this.buffer.push(entry);
          // 写入磁盘缓冲
          this.writeBuffer.push(JSON.stringify(entry));
        }

        this.totalBatches++;
        this.sessions.set(batch.sessionId, {
          lastSeen: serverTime,
          logCount: (this.sessions.get(batch.sessionId)?.logCount || 0) + batch.logs.length,
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            accepted: batch.logs.length,
            batchId: batch.batchId,
            status: "ok",
            serverTime,
          })
        );
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ accepted: 0, status: "error", error: "invalid JSON" }));
      }
    });
  }
}

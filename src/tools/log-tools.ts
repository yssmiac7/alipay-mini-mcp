import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { LogCollector } from "../services/log-collector.js";

export function registerLogTools(server: McpServer, collector: LogCollector) {
  server.tool(
    "start_log_capture",
    "启动本地 HTTP 日志收集服务器。小程序端 log-bridge.ts 会将运行时日志 POST 到此服务器。默认端口 5701。",
    {
      port: z.number().int().min(1024).max(65535).default(5701).describe("HTTP 服务器监听端口"),
    },
    async ({ port }) => {
      try {
        await collector.start(port);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                success: true,
                port,
                url: `http://127.0.0.1:${port}`,
                message: "日志收集已启动，请确保小程序的 LOG_BRIDGE_URL 指向此地址",
              }),
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: JSON.stringify({ success: false, error: err.message }) }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "stop_log_capture",
    "停止日志收集 HTTP 服务器，返回本次会话的统计摘要（总日志数、批次数、会话时长）",
    {},
    async () => {
      const stats = await collector.stop();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, stats }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "get_captured_logs",
    "按条件检索已捕获的运行时日志。可按 level（DEBUG/INFO/WARN/ERROR）、时间起点、条数限制过滤。",
    {
      level: z.enum(["DEBUG", "INFO", "WARN", "ERROR"]).optional().describe("日志级别过滤"),
      since: z.string().optional().describe("ISO 时间戳起点，如 2026-05-13T10:00:00.000Z"),
      limit: z.number().int().min(1).max(1000).default(200).describe("最多返回条数"),
    },
    async ({ level, since, limit }) => {
      const logs = collector.getLogs({ level, since, limit });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ total: logs.length, logs }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "get_log_bridge_status",
    "查看日志收集器当前运行状态：是否运行中、端口、已收集日志数、活跃会话数",
    {},
    async () => {
      const stats = collector.getStats();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                running: collector.isRunning(),
                port: collector.getPort(),
                ...stats,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "clear_captured_logs",
    "清空内存中所有已捕获的日志缓冲区",
    {},
    async () => {
      const cleared = collector.clearLogs();
      return {
        content: [{ type: "text", text: JSON.stringify({ success: true, cleared }) }],
      };
    }
  );
}

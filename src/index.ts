import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { Builder } from "./services/builder.js";
import { Analyzer } from "./services/analyzer.js";
import { LogCollector } from "./services/log-collector.js";
import { registerBuildTools } from "./tools/build-tools.js";
import { registerAnalyzeTools } from "./tools/analyze-tools.js";
import { registerLogTools } from "./tools/log-tools.js";

export async function startMCPServer() {
  const config = loadConfig();

  const server = new McpServer({
    name: "alipay-mini-mcp",
    version: "0.1.0",
  });

  // 初始化服务
  const builder = new Builder(config);
  const analyzer = new Analyzer(config);
  const collector = new LogCollector(config.logsDir, config.logBufferLimit);

  // 注册 Tools
  registerBuildTools(server, builder);
  registerAnalyzeTools(server, analyzer);
  registerLogTools(server, collector);

  // STDIO 通信
  const transport = new StdioServerTransport();
  try {
    await server.connect(transport);
  } catch (err) {
    console.error("[alipay-mini-mcp] Failed to connect transport:", err);
    process.exit(1);
  }

  // 日志输出到 stderr 避免干扰 STDIO JSON-RPC 流
  console.error(`[alipay-mini-mcp] Server started (project: ${config.projectRoot})`);

  // STDIO 断开后清理资源，确保进程能正常退出
  const cleanup = async () => {
    console.error("[alipay-mini-mcp] Shutting down...");
    if (collector.isRunning()) {
      await collector.stop();
    }
    process.exit(0);
  };

  process.on("SIGTERM", cleanup);
  process.on("SIGINT", cleanup);
  process.stdin.on("close", cleanup);
}

// CLI 入口通过 cli.ts 调用，此处不做自动启动
// （避免 init/uninit 命令也触发 MCP Server）


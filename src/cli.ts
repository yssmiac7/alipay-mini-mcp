#!/usr/bin/env node
/**
 * alipay-mini-mcp CLI 入口
 *
 * 双角色设计：
 *   npx alipay-mini-mcp           → 启动 MCP Server（STDIO transport）
 *   npx alipay-mini-mcp init      → 一键接入项目
 *   npx alipay-mini-mcp uninit    → 一键移除
 */

const subcommand = process.argv[2];

if (!subcommand) {
  // MCP Server 模式
  const { startMCPServer } = await import("./index.js");
  await startMCPServer();
} else if (subcommand === "init") {
  const { runInit } = await import("./init.js");
  await runInit(process.argv.slice(3));
} else if (subcommand === "uninit") {
  const { runUninit } = await import("./uninit.js");
  await runUninit();
} else if (subcommand === "--version" || subcommand === "-v") {
  // Dynamic import of package.json for ESM
  const fs = await import("fs");
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf-8"));
  console.log(pkg.version);
} else if (subcommand === "--help" || subcommand === "-h") {
  console.log(`alipay-mini-mcp — 支付宝小程序 MCP Server

Usage:
  npx alipay-mini-mcp             启动 MCP Server (Claude Code 自动调用)
  npx alipay-mini-mcp init        在当前项目接入 alipay-mini-mcp
  npx alipay-mini-mcp uninit      从当前项目移除 alipay-mini-mcp
  npx alipay-mini-mcp --version   显示版本号
  npx alipay-mini-mcp --help      显示帮助`);
} else {
  console.error(`Unknown command: ${subcommand}`);
  console.error(`Usage: npx alipay-mini-mcp [init|uninit|--version|--help]`);
  process.exit(1);
}

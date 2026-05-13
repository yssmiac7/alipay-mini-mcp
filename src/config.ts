import { resolve } from "path";

/** 从环境变量加载配置，缺失字段使用默认值 */
export function loadConfig() {
  const projectRoot = process.env.PROJECT_ROOT
    ? resolve(process.env.PROJECT_ROOT)
    : process.cwd();

  return {
    // 消费项目的根目录（Claude Code 默认工作目录即为项目根）
    projectRoot,
    // 编译输出目录
    distPath: resolve(projectRoot, "dist"),
    // 源代码目录
    srcPath: resolve(projectRoot, "src"),
    // Log Bridge HTTP 端口
    logPort: parseInt(process.env.LOG_PORT || "5701", 10),
    // 日志缓冲区上限
    logBufferLimit: parseInt(process.env.LOG_BUFFER_LIMIT || "5000", 10),
    // 运行时日志持久化目录（按天 JSONL，7 天自动清理）
    // 存到当前工程的 .alipay-mini-mcp/logs/ 下，跟着工程走
    logsDir: process.env.LOGS_DIR
      ? resolve(process.env.LOGS_DIR)
      : resolve(projectRoot, ".alipay-mini-mcp", "logs"),
    // Node 可执行文件名
    nodePath: process.env.NODE_PATH || "node",
    // npm 可执行文件名（Windows 下需要 .cmd 后缀）
    npmPath: process.env.NPM_PATH || (process.platform === "win32" ? "npm.cmd" : "npm"),
  };
}

export type Config = ReturnType<typeof loadConfig>;

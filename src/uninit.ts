import { existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { unpatchDevConfig } from "./patchers/patch-dev-config.js";
import { unpatchGlobalDts } from "./patchers/patch-global-dts.js";
import { unpatchAppTs } from "./patchers/patch-app-ts.js";
import type { InitLock } from "./types.js";

const LOCK_FILE = "alipay-mini-mcp.lock.json";

export async function runUninit() {
  const projectRoot = resolve(".");
  const lockPath = join(projectRoot, LOCK_FILE);

  console.log(`[alipay-mini-mcp] 移除接入: ${projectRoot}\n`);

  if (!existsSync(lockPath)) {
    console.error("  [error] 未找到 alipay-mini-mcp.lock.json，无法精确回滚");
    console.error("  请手动删除 .mcp.json 和 src/utils/log-bridge.ts");
    process.exit(1);
  }

  const lock: InitLock = JSON.parse(readFileSync(lockPath, "utf-8"));

  // 删除 init 时创建的文件
  for (const file of lock.filesCreated) {
    const p = join(projectRoot, file);
    if (existsSync(p)) {
      unlinkSync(p);
      console.log(`  [ok] removed ${file}`);
    }
  }

  // 回滚修改过的文件：直接用备份还原
  for (const mod of lock.filesModified) {
    const p = join(projectRoot, mod.path);
    if (!existsSync(p)) continue;

    if (mod.backup) {
      unpatchDevConfig(p, mod.backup);
      console.log(`  [ok] reverted ${mod.path}`);
    } else {
      let rolled = false;
      if (mod.path === "config/dev.js") {
        rolled = unpatchDevConfig(p);
      } else if (mod.path === "global.d.ts") {
        rolled = unpatchGlobalDts(p);
      } else if (mod.path === "src/app.ts") {
        rolled = unpatchAppTs(p);
      }
      if (rolled) console.log(`  [ok] reverted ${mod.path}`);
      else console.log(`  [warn] ${mod.path} cannot be reverted, please check manually`);
    }
  }

  // 清理 .gitignore 中的 MCP 条目
  const gitignorePath = join(projectRoot, ".gitignore");
  if (existsSync(gitignorePath)) {
    let gi = readFileSync(gitignorePath, "utf-8");
    if (gi.includes("alipay-mini-mcp")) {
      const lines = gi.split("\n");
      const startIdx = lines.findIndex((l) => l.includes("# alipay-mini-mcp 本地调试"));
      const endIdx = lines.findIndex((l) => l.includes("以下文件被 alipay-mini-mcp init 修改过"));
      if (startIdx >= 0 && endIdx > startIdx) {
        lines.splice(startIdx, endIdx - startIdx + 1);
        // 移除块前后多余的空行
        while (lines[startIdx]?.trim() === "") lines.splice(startIdx, 1);
      }
      writeFileSync(gitignorePath, lines.join("\n").trimEnd() + "\n", "utf-8");
      console.log("  [ok] cleaned .gitignore");
    }
  }

  // 删除 .alipay-mini-mcp/ 日志目录
  const logDir = join(projectRoot, ".alipay-mini-mcp");
  if (existsSync(logDir)) {
    try {
      rmSync(logDir, { recursive: true, force: true });
      console.log("  [ok] removed .alipay-mini-mcp/");
    } catch { /* fail silently */ }
  }

  // 删除锁文件自身
  if (existsSync(lockPath)) {
    unlinkSync(lockPath);
    console.log("  [ok] removed alipay-mini-mcp.lock.json");
  }

  console.log("\n✅ alipay-mini-mcp 已从此项目移除");
}

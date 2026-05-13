import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from "fs";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { patchDevConfig } from "./patchers/patch-dev-config.js";
import { patchGlobalDts } from "./patchers/patch-global-dts.js";
import { patchAppTs } from "./patchers/patch-app-ts.js";
import type { InitLock } from "./types.js";

const LOCK_FILE = "alipay-mini-mcp.lock.json";

export async function runInit(args: string[]) {
  const projectRoot = resolve(args[0] || ".");
  console.log(`[alipay-mini-mcp] 初始化项目: ${projectRoot}\n`);

  // 1. 检测项目类型
  const projectType = detectProjectType(projectRoot);
  console.log(`  项目类型: ${projectType}\n`);

  // 初始化快照
  const lock: InitLock = {
    version: "0.1.0",
    createdAt: new Date().toISOString(),
    filesCreated: [],
    filesModified: [],
  };

  const srcPath = join(projectRoot, "src");

  // 2. 写入 .mcp.json
  const mcpJsonPath = join(projectRoot, ".mcp.json");
  if (existsSync(mcpJsonPath)) {
    console.log("  [skip] .mcp.json exists");
  } else {
    copyTemplate("mcp-json.tpl", mcpJsonPath);
    lock.filesCreated.push(".mcp.json");
    console.log("  [ok] .mcp.json");
  }

  // 3. 复制 log-bridge.ts
  const bridgeDir = join(srcPath, "utils");
  const bridgePath = join(bridgeDir, "log-bridge.ts");
  if (!existsSync(bridgeDir)) mkdirSync(bridgeDir, { recursive: true });
  if (existsSync(bridgePath)) {
    console.log("  [skip] src/utils/log-bridge.ts exists");
  } else {
    copyTemplate("log-bridge.ts", bridgePath);
    lock.filesCreated.push("src/utils/log-bridge.ts");
    console.log("  [ok] src/utils/log-bridge.ts");
  }

  // 4. 修改 config/dev.js（仅 Taro 项目）
  if (projectType === "taro") {
    const devConfigPath = join(projectRoot, "config", "dev.js");
    if (existsSync(devConfigPath)) {
      const backup = readFileSync(devConfigPath, "utf-8");
      const patched = patchDevConfig(devConfigPath);
      if (patched) {
        lock.filesModified.push({ path: "config/dev.js", backup });
        console.log("  [ok] config/dev.js");
      }
    } else {
      console.log("  [warn] config/dev.js not found, skipping");
    }
  }

  // 5. 修改 global.d.ts
  const globalDtsPath = join(projectRoot, "global.d.ts");
  if (existsSync(globalDtsPath)) {
    const backup = readFileSync(globalDtsPath, "utf-8");
    const patched = patchGlobalDts(globalDtsPath);
    if (patched) {
      lock.filesModified.push({ path: "global.d.ts", backup });
      console.log("  [ok] global.d.ts");
    }
  } else {
    writeFileSync(globalDtsPath, `declare const LOG_BRIDGE_URL: string; // @alipay-mini-mcp\n`);
    lock.filesCreated.push("global.d.ts");
    console.log("  [ok] global.d.ts (created)");
  }

  // 6. 修改 app.ts
  const appTsPath = join(srcPath, "app.ts");
  if (existsSync(appTsPath)) {
    const backup = readFileSync(appTsPath, "utf-8");
    const patched = patchAppTs(appTsPath);
    if (patched) {
      lock.filesModified.push({ path: "src/app.ts", backup });
      console.log("  [ok] src/app.ts");
    }
  } else {
    console.log("  [warn] src/app.ts not found, skipping");
  }

  // 7. 修改 .gitignore
  const gitignorePath = join(projectRoot, ".gitignore");
  const gitignoreEntries = `\n# alipay-mini-mcp 本地调试（不提交）\n.mcp.json\n.alipay-mini-mcp/\nalipay-mini-mcp.lock.json\nsrc/utils/log-bridge.ts\n# 以下文件被 alipay-mini-mcp init 修改过，uninit 可逆，请勿提交这些改动：\n`;
  if (existsSync(gitignorePath)) {
    let gi = readFileSync(gitignorePath, "utf-8");
    if (!gi.includes("alipay-mini-mcp")) {
      // 确保追加在独立的新行上，防止原文件末尾无换行导致拼接错误
      gi = gi.trimEnd() + "\n";
      writeFileSync(gitignorePath, gi + gitignoreEntries.trimStart());
      console.log("  [ok] .gitignore");
    } else {
      console.log("  [skip] .gitignore already has entries");
    }
  } else {
    writeFileSync(gitignorePath, gitignoreEntries.trimStart());
    console.log("  [ok] .gitignore (created)");
  }

  // 写入锁文件
  writeFileSync(join(projectRoot, LOCK_FILE), JSON.stringify(lock, null, 2), "utf-8");

  console.log(`
✅ alipay-mini-mcp 已接入当前项目
⚠️  请重启 Claude Code 以使 MCP Server 生效`);
}

/** 检测项目类型 */
function detectProjectType(projectRoot: string): "taro" | "native-alipay" {
  const pkgPath = join(projectRoot, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    if (pkg.dependencies?.["@tarojs/taro"] || pkg.devDependencies?.["@tarojs/cli"]) {
      return "taro";
    }
  }
  return "native-alipay";
}

/** 从 MCP 包的 templates 目录复制模板文件 */
function copyTemplate(templateName: string, dest: string): void {
  const selfDir = dirname(fileURLToPath(import.meta.url));
  // 模板位于 dist/../src/templates/（开发阶段和 npm 发布后均在同一相对路径）
  const src = join(selfDir, "../src/templates", templateName);
  if (existsSync(src)) {
    copyFileSync(src, dest);
    return;
  }
  throw new Error(`Template not found: ${templateName}`);
}

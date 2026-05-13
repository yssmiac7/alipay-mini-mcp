import { readFileSync, writeFileSync } from "fs";

const PATCH_MARKER = "// @alipay-mini-mcp";

/** 在 config/dev.js 的 defineConstants 块中将 ENABLE_REMOTE_LOG 改为 true，并追加 LOG_BRIDGE_URL */
export function patchDevConfig(filePath: string): boolean {
  let content = readFileSync(filePath, "utf-8");

  if (content.includes(PATCH_MARKER)) {
    console.log("  [skip] config/dev.js already patched");
    return false;
  }

  // 原地替换 ENABLE_REMOTE_LOG 原有值 false → true
  if (content.includes("ENABLE_REMOTE_LOG: JSON.stringify(false)")) {
    content = content.replace(
      "ENABLE_REMOTE_LOG: JSON.stringify(false)",
      "ENABLE_REMOTE_LOG: JSON.stringify(true)"
    );
  }

  // 在 defineConstants 闭合 } 前追加 LOG_BRIDGE_URL
  const startMatch = content.match(/defineConstants:\s*\{/);
  if (!startMatch) {
    console.warn("  [warn] defineConstants block not found, skipping");
    return false;
  }

  const startIdx = startMatch.index! + startMatch[0].length;
  let depth = 1;
  let endIdx = startIdx;
  for (let i = startIdx; i < content.length && depth > 0; i++) {
    if (content[i] === "{") depth++;
    else if (content[i] === "}") {
      depth--;
      if (depth === 0) endIdx = i;
    }
  }

  const indentMatch = content.slice(0, endIdx).match(/\n(\s*)$/);
  const indent = indentMatch ? indentMatch[1] + "  " : "  ";
  const beforeClose = content.slice(0, endIdx).trimEnd();
  const lead = beforeClose.endsWith(",") ? "\n" : ",\n";

  const insertion = `${lead}${indent}${PATCH_MARKER}\n${indent}LOG_BRIDGE_URL: JSON.stringify("http://127.0.0.1:5701"),\n`;
  content = content.slice(0, endIdx) + insertion + content.slice(endIdx);
  writeFileSync(filePath, content, "utf-8");
  return true;
}

/** 还原：优先用备份，否则尝试移除 patch */
export function unpatchDevConfig(filePath: string, originalContent?: string): boolean {
  if (originalContent) {
    writeFileSync(filePath, originalContent, "utf-8");
    return true;
  }
  // fallback: regex 移除 marker block
  let content = readFileSync(filePath, "utf-8");
  if (!content.includes(PATCH_MARKER)) return false;
  content = content.replace(
    "ENABLE_REMOTE_LOG: JSON.stringify(true)",
    "ENABLE_REMOTE_LOG: JSON.stringify(false)"
  );
  content = content.replace(
    /\n\s*,\s*\n\s*\/\/\s*@alipay-mini-mcp[\s\S]*?LOG_BRIDGE_URL[^\n]*\n/,
    "\n"
  );
  writeFileSync(filePath, content, "utf-8");
  return true;
}

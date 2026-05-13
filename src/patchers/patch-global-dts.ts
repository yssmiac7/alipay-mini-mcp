import { readFileSync, writeFileSync } from "fs";

const PATCH_LINE = "declare const LOG_BRIDGE_URL: string; // @alipay-mini-mcp";

/** 在 global.d.ts 追加 LOG_BRIDGE_URL 类型声明 */
export function patchGlobalDts(filePath: string): boolean {
  let content = readFileSync(filePath, "utf-8");

  if (content.includes("@alipay-mini-mcp")) {
    console.log("  [skip] global.d.ts already patched");
    return false;
  }

  content = content.trimEnd() + "\n" + PATCH_LINE + "\n";
  writeFileSync(filePath, content, "utf-8");
  return true;
}

/** 移除 global.d.ts 中由 init 追加的行 */
export function unpatchGlobalDts(filePath: string): boolean {
  let content = readFileSync(filePath, "utf-8");
  if (!content.includes("@alipay-mini-mcp")) return false;

  const lines = content.split("\n");
  const cleaned = lines.filter((l) => !l.includes("@alipay-mini-mcp"));
  writeFileSync(filePath, cleaned.join("\n"), "utf-8");
  return true;
}

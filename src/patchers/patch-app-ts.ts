import { readFileSync, writeFileSync } from "fs";

const PATCH_LINE = `import "@/utils/log-bridge"; // @alipay-mini-mcp`;

/** 在 app.ts 末尾追加 log-bridge import */
export function patchAppTs(filePath: string): boolean {
  let content = readFileSync(filePath, "utf-8");

  if (content.includes("@alipay-mini-mcp")) {
    console.log("  [skip] app.ts already patched");
    return false;
  }

  // 在文件末尾追加
  content = content.trimEnd() + "\n" + PATCH_LINE + "\n";
  writeFileSync(filePath, content, "utf-8");
  return true;
}

/** 移除 app.ts 中的 log-bridge import */
export function unpatchAppTs(filePath: string): boolean {
  let content = readFileSync(filePath, "utf-8");
  if (!content.includes("@alipay-mini-mcp")) return false;

  const lines = content.split("\n");
  const cleaned = lines.filter((l) => !l.includes("@alipay-mini-mcp"));
  writeFileSync(filePath, cleaned.join("\n"), "utf-8");
  return true;
}

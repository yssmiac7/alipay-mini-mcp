import { readdirSync, statSync, readFileSync, existsSync } from "fs";
import { join, resolve, relative, basename } from "path";
import type { Config } from "../config.js";
import type {
  TreeNode,
  PageInfo,
  ApiEndpoint,
  Issue,
  SearchMatch,
  ProjectConfig,
} from "../types.js";

export class Analyzer {
  private config: Config;

  constructor(config: Config) {
    this.config = config;
  }

  /** 安全检查：确保请求路径在 src/ 下，防止目录穿越 */
  private safePath(targetPath: string): string {
    const resolved = resolve(this.config.projectRoot, targetPath);
    const srcPath = this.config.srcPath;
    if (!resolved.startsWith(srcPath)) {
      throw new Error(`Access denied: path must be under src/ (got ${targetPath})`);
    }
    return resolved;
  }

  /** 返回目录树 */
  readStructure(relPath?: string, depth = 3): TreeNode[] {
    const basePath = relPath ? this.safePath(relPath) : this.config.srcPath;
    if (!existsSync(basePath)) return [];
    return this.buildTree(basePath, depth, this.config.srcPath);
  }

  private buildTree(dirPath: string, depth: number, srcRoot: string): TreeNode[] {
    if (depth < 0) return [];
    const entries: TreeNode[] = [];
    try {
      const items = readdirSync(dirPath);
      for (const name of items) {
        if (name.startsWith(".")) continue;
        const fullPath = join(dirPath, name);
        const stat = statSync(fullPath);
        const node: TreeNode = {
          name,
          type: stat.isDirectory() ? "directory" : "file",
          path: relative(srcRoot, fullPath).replace(/\\/g, "/"),
        };
        if (stat.isDirectory()) {
          node.children = this.buildTree(fullPath, depth - 1, srcRoot);
        } else {
          node.size = stat.size;
        }
        entries.push(node);
      }
    } catch (err) {
      console.error(`[Analyzer] Failed to read directory: ${dirPath}`, err);
    }
    return entries;
  }

  /** 读取源文件 */
  readSourceFile(relPath: string): string {
    const fullPath = this.safePath(relPath);
    if (!existsSync(fullPath)) {
      throw new Error(`File not found: ${relPath}`);
    }
    return readFileSync(fullPath, "utf-8");
  }

  /** 列出所有页面 */
  listPages(): PageInfo[] {
    const configPath = join(this.config.srcPath, "app.config.ts");
    if (!existsSync(configPath)) return [];
    const content = readFileSync(configPath, "utf-8");
    const pages: PageInfo[] = [];

    // 解析 pages 数组
    const pagesMatch = content.match(/pages:\s*\[([\s\S]*?)\]/);
    if (pagesMatch) {
      const pageStrs = pagesMatch[1].match(/['"]([^'"]+)['"]/g) || [];
      for (const ps of pageStrs) {
        const path = ps.replace(/['"]/g, "");
        pages.push({ name: basename(path), path, isSubPackage: false });
      }
    }

    // 解析 subPackages
    const subMatch = content.match(/subPackages:\s*\[([\s\S]*?)\]/);
    if (subMatch) {
      const subBlocks = subMatch[1].split("},");
      for (const block of subBlocks) {
        const rootMatch = block.match(/root:\s*['"]([^'"]+)['"]/);
        const subPagesMatch = block.match(/pages:\s*\[([\s\S]*?)\]/);
        if (rootMatch && subPagesMatch) {
          const root = rootMatch[1];
          const pageStrs = subPagesMatch[1].match(/['"]([^'"]+)['"]/g) || [];
          for (const ps of pageStrs) {
            const p = ps.replace(/['"]/g, "");
            pages.push({ name: basename(p), path: `${root}/${p}`, isSubPackage: true, subPackageRoot: root });
          }
        }
      }
    }
    return pages;
  }

  /** 扫描 API 端点 */
  listApiEndpoints(): ApiEndpoint[] {
    const apisDir = join(this.config.srcPath, "apis");
    if (!existsSync(apisDir)) return [];
    const endpoints: ApiEndpoint[] = [];
    // 扫描 src/utils/ 下所有 .ts 文件，收集 BASE_URL 常量
    const utilsDir = join(this.config.srcPath, "utils");
    const requestFiles = existsSync(utilsDir)
      ? readdirSync(utilsDir).filter((f) => f.endsWith(".ts")).map((f) => join(utilsDir, f))
      : [];

    // 收集所有 baseUrl 变量
    const baseUrls: Map<string, string> = new Map();
    for (const rf of requestFiles) {
      if (!existsSync(rf)) continue;
      const content = readFileSync(rf, "utf-8");
      const baseMatches = content.matchAll(/const\s+(\w*BASE_URL)\s*[:=]\s*['"]([^'"]+)['"]/g);
      for (const m of baseMatches) {
        baseUrls.set(m[1], m[2]);
      }
    }

    // 递归扫描 apis 目录中所有文件的 request 调用
    const apiFiles: Array<{ path: string; content: string }> = [];
    this.collectApiFiles(apisDir, apiFiles);
    for (const { path: filePath, content } of apiFiles) {
      const fileName = relative(apisDir, filePath).replace(/\\/g, "/");
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const urlMatch = line.match(/request\(\s*['"]([^'"]+)['"]/);
        if (urlMatch) {
          const url = urlMatch[1];
          // 尝试匹配 baseUrl 常量
          let baseUrl = "";
          for (const [name, val] of baseUrls) {
            if (url.startsWith(val) || line.includes(name)) {
              baseUrl = val;
              break;
            }
          }
          endpoints.push({
            method: "POST",
            url,
            baseUrl,
            sourceFile: `src/apis/${fileName}`,
            lineNumber: i + 1,
          });
        }
      }
    }
    return endpoints;
  }

  /** 递归收集 APIs 目录的文件 */
  private collectApiFiles(
    dir: string,
    result: Array<{ path: string; content: string }>
  ): void {
    if (!existsSync(dir)) return;
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          this.collectApiFiles(fullPath, result);
        } else if (entry.isFile() && entry.name.endsWith(".ts")) {
          result.push({ path: fullPath, content: readFileSync(fullPath, "utf-8") });
        }
      }
    } catch { /* skip unreadable */ }
  }

  /** 搜索代码 */
  searchCode(pattern: string, include?: string[], exclude?: string[]): SearchMatch[] {
    const matches: SearchMatch[] = [];
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, "g");
    } catch {
      return [{ file: "", line: 0, match: "", context: `Invalid regex: ${pattern}` }];
    }

    const defaultInclude = ["**/*.ts", "**/*.vue", "**/*.js"];
    const defaultExclude = ["**/node_modules/**", "**/dist/**"];

    this.walkFiles(
      this.config.srcPath,
      include || defaultInclude,
      exclude || defaultExclude,
      (filePath, content) => {
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          let match;
          while ((match = regex.exec(lines[i])) !== null) {
            matches.push({
              file: relative(this.config.projectRoot, filePath).replace(/\\/g, "/"),
              line: i + 1,
              match: match[0],
              context: lines[i].trim(),
            });
            if (matches.length >= 200) return; // 上限
          }
        }
      }
    );
    return matches;
  }

  /** 查找代码问题 */
  findIssues(type?: string): Issue[] {
    const issues: Issue[] = [];
    const jsFiles = ["**/*.ts", "**/*.vue", "**/*.js"];
    const exclude = ["**/node_modules/**", "**/dist/**"];

    if (!type || type === "console") {
      this.walkFiles(this.config.srcPath, jsFiles, exclude, (filePath, content) => {
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (/console\.(log|info|warn|error|debug)\s*\(/.test(lines[i]) &&
              !lines[i].includes("// skip-console-check")) {
            issues.push({
              severity: "warning",
              message: "console.* call found, consider using logger",
              file: relative(this.config.projectRoot, filePath).replace(/\\/g, "/"),
              line: i + 1,
              type: "console",
            });
          }
        }
      });
    }
    return issues;
  }

  /** 项目配置快照 */
  getProjectConfig(): ProjectConfig {
    const pkgPath = join(this.config.projectRoot, "package.json");
    const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, "utf-8")) : {};
    const isTaro = !!(
      pkg.dependencies?.["@tarojs/taro"] ||
      pkg.devDependencies?.["@tarojs/cli"]
    );
    const taroVersion =
      pkg.dependencies?.["@tarojs/taro"] || pkg.devDependencies?.["@tarojs/taro"] || "";
    const pages = this.listPages();
    const apiCount = this.listApiEndpoints().length;

    return {
      projectType: isTaro ? "taro" : "native-alipay",
      taroVersion: taroVersion || undefined,
      pages: pages.length,
      subPackages: pages.filter((p) => p.isSubPackage).map((p) => p.subPackageRoot!).filter(Boolean),
      apiCount,
      appEnv: process.env.APP_ENV || "unknown",
    };
  }

  /** 递归遍历文件 */
  private walkFiles(
    dir: string,
    include: string[],
    exclude: string[],
    callback: (filePath: string, content: string) => void
  ): void {
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        const relPath = relative(this.config.projectRoot, fullPath).replace(/\\/g, "/");

        if (exclude.some((pat) => this.matchGlob(relPath, pat))) continue;

        if (entry.isDirectory()) {
          this.walkFiles(fullPath, include, exclude, callback);
        } else if (entry.isFile() && include.some((pat) => this.matchGlob(relPath, pat))) {
          try {
            const content = readFileSync(fullPath, "utf-8");
            callback(fullPath, content);
          } catch { /* skip unreadable files */ }
        }
      }
    } catch { /* skip unreadable directories */ }
  }

  /** 简易 glob 匹配（支持 ** 和 *） */
  private matchGlob(str: string, pattern: string): boolean {
    const re = pattern
      .replace(/\./g, "\\.")
      .replace(/\*\*/g, "___DOUBLESTAR___")
      .replace(/\*/g, "[^/]*")
      .replace(/___DOUBLESTAR___/g, ".*")
      .replace(/\?/g, ".");
    return new RegExp(`^${re}$`, "i").test(str);
  }
}

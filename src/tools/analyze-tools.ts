import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Analyzer } from "../services/analyzer.js";

export function registerAnalyzeTools(server: McpServer, analyzer: Analyzer) {
  server.tool(
    "read_project_structure",
    "返回项目 src/ 目录的树形结构，可指定子路径和深度（默认 3 层，最大 5 层）",
    {
      path: z.string().optional().describe("相对于 src/ 的子路径，不传则从 src/ 根开始"),
      depth: z.number().min(1).max(5).default(3).describe("树的深度，1-5"),
    },
    async ({ path, depth }) => {
      const tree = analyzer.readStructure(path, depth);
      return {
        content: [{ type: "text", text: JSON.stringify(tree, null, 2) }],
      };
    }
  );

  server.tool(
    "read_source_file",
    "读取 src/ 下的源文件内容。路径会被校验，禁止访问 src/ 以外的文件。",
    {
      path: z.string().describe("相对于 src/ 的文件路径，如 utils/request.ts"),
    },
    async ({ path }) => {
      try {
        const content = analyzer.readSourceFile(path);
        return {
          content: [{ type: "text", text: content }],
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: JSON.stringify({ error: err.message }) }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "list_pages",
    "解析 app.config.ts 列出所有页面和分包页面",
    {},
    async () => {
      const pages = analyzer.listPages();
      return {
        content: [{ type: "text", text: JSON.stringify(pages, null, 2) }],
      };
    }
  );

  server.tool(
    "list_api_endpoints",
    "扫描 src/apis/ 目录汇总所有 API 调用（URL、方法、来源文件、所属网关）",
    {},
    async () => {
      const endpoints = analyzer.listApiEndpoints();
      return {
        content: [{ type: "text", text: JSON.stringify(endpoints, null, 2) }],
      };
    }
  );

  server.tool(
    "find_issues",
    "查找代码中的潜在问题：console.log 残留（未使用 logger 的调用）等",
    {
      type: z.string().optional().describe("问题类型: console（默认）"),
    },
    async ({ type }) => {
      const issues = analyzer.findIssues(type);
      const summary = {
        total: issues.length,
        bySeverity: {
          warning: issues.filter((i) => i.severity === "warning").length,
          error: issues.filter((i) => i.severity === "error").length,
        },
        issues: issues.slice(0, 100),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
      };
    }
  );

  server.tool(
    "check_project_config",
    "返回当前项目的配置快照：项目类型、Taro 版本、页面数、API 数量等",
    {},
    async () => {
      const config = analyzer.getProjectConfig();
      return {
        content: [{ type: "text", text: JSON.stringify(config, null, 2) }],
      };
    }
  );

  server.tool(
    "search_code",
    "在 src/ 目录中用正则表达式搜索代码，返回匹配的文件、行号和上下文",
    {
      pattern: z.string().describe("正则表达式搜索关键词"),
      include: z.string().optional().describe("文件过滤 glob，逗号分隔，默认 **/*.ts,**/*.vue,**/*.js"),
      exclude: z.string().optional().describe("排除文件 glob，逗号分隔，默认 **/node_modules/**,**/dist/**"),
    },
    async ({ pattern, include, exclude }) => {
      const matches = analyzer.searchCode(
        pattern,
        include ? include.split(",").map((s) => s.trim()) : undefined,
        exclude ? exclude.split(",").map((s) => s.trim()) : undefined
      );
      return {
        content: [{ type: "text", text: JSON.stringify({ total: matches.length, matches: matches.slice(0, 200) }, null, 2) }],
      };
    }
  );
}

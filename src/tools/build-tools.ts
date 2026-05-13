import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Builder } from "../services/builder.js";

export function registerBuildTools(server: McpServer, builder: Builder) {
  server.tool(
    "build_miniprogram",
    "编译支付宝小程序项目。env=dev 执行 build:dev，env=prod 执行 build（默认）。完成后返回完整编译输出和错误列表。",
    {
      env: z.enum(["dev", "prod"]).default("prod").describe("编译环境: dev 或 prod"),
    },
    async ({ env }) => {
      const result = await builder.build(env);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "get_last_build_result",
    "返回上次编译的结果缓存（含输出、错误列表、耗时）",
    {},
    async () => {
      const result = builder.getLastResult();
      if (!result) {
        return {
          content: [{ type: "text", text: JSON.stringify({ message: "尚无编译记录" }) }],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    "cancel_build",
    "终止正在运行的编译进程。如果当前没有编译任务则返回 false。",
    {},
    async () => {
      const cancelled = builder.cancel();
      return {
        content: [{ type: "text", text: JSON.stringify({ success: cancelled }) }],
      };
    }
  );

  server.tool(
    "get_build_status",
    "查询当前是否有编译正在进行中",
    {},
    async () => {
      return {
        content: [{ type: "text", text: JSON.stringify({ building: builder.isRunning() }) }],
      };
    }
  );
}

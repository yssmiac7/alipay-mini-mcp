/**
 * Remote Log Bridge — 支付宝小程序运行时日志收集
 *
 * 由 alipay-mini-mcp init 自动生成。猴子补丁 Logger 单例，将运行时日志
 * 批量 POST 到 MCP Server 的 HTTP 端点。对小程序原有逻辑零侵入。
 *
 * 如需移除: npx alipay-mini-mcp uninit
 */
import { logger } from "@/utils/logger";
import Taro from "@tarojs/taro";

// 编译时常量（Taro defineConstants 注入）
declare const ENABLE_REMOTE_LOG: boolean | undefined;
declare const LOG_BRIDGE_URL: string | undefined;
declare const APP_ENV: string | undefined;

const BRIDGE_URL =
  (typeof LOG_BRIDGE_URL !== "undefined" ? LOG_BRIDGE_URL : undefined) ||
  "http://127.0.0.1:5701";
const ENABLED =
  typeof ENABLE_REMOTE_LOG !== "undefined" ? ENABLE_REMOTE_LOG : true;

if (!ENABLED) {
  console.info("[LogBridge] Disabled (ENABLE_REMOTE_LOG=false)");
} else if (!logger) {
  console.warn("[LogBridge] Logger not found, log capture disabled");
} else {
  console.info("[LogBridge] Starting, target:", BRIDGE_URL);

  const sessionId = `s_${Date.now().toString(36)}`;
  let buffer: Array<{ timestamp: string; level: string; message: string }> = [];
  let batchId = 0;
  let sendCount = 0;
  let failCount = 0;
  const MAX_BUF = 500;
  const BATCH = 20;

  // Monkey-patch Logger 输出方法
  const methods = ["debug", "info", "warn", "error"] as const;
  for (const method of methods) {
    if (typeof (logger as any)[method] !== "function") continue;
    const original = (logger as any)[method].bind(logger);
    (logger as any)[method] = function (...args: any[]) {
      original(...args);
      const msg = args
        .map((a: any) => (typeof a === "string" ? a : safeStringify(a)))
        .join(" ");
      buffer.push({
        timestamp: new Date().toISOString(),
        level: method.toUpperCase(),
        message: msg.slice(0, 1000),
      });
      if (buffer.length > MAX_BUF) buffer.shift();
      if (buffer.length >= BATCH) flush();
    };
  }

  console.info("[LogBridge] Patched", methods.length, "logger methods");

  // 定时 flush
  setInterval(flush, 2000);

  function flush(): void {
    if (buffer.length === 0) return;
    const batch = {
      sessionId,
      appVersion: typeof APP_ENV !== "undefined" ? APP_ENV : "unknown",
      logs: [...buffer],
      batchId: ++batchId,
      timestamp: Date.now(),
    };
    const sending = buffer;
    buffer = [];

    console.info("[LogBridge] Flush #" + batch.batchId + ", " + sending.length + " logs to " + BRIDGE_URL);

    Taro.request({
      url: BRIDGE_URL + "/api/v1/logs",
      method: "POST",
      data: JSON.stringify(batch),
      header: { "content-type": "application/json" },
      dataType: "text",
      success: () => {
        sendCount++;
        if (sendCount % 10 === 0) {
          console.info("[LogBridge] Sent " + sendCount + " batches");
        }
      },
      fail: (err: any) => {
        failCount++;
        console.warn("[LogBridge] Send failed (" + failCount + "):", err?.errMsg || err);
        // 重入缓冲区（不溢出）
        if (buffer.length + sending.length <= MAX_BUF) {
          buffer.unshift(...sending);
        }
      },
      timeout: 5000,
    });
  }

  function safeStringify(v: any): string {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
}

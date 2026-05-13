import { spawn, ChildProcess } from "child_process";
import type { BuildResult } from "../types.js";
import type { Config } from "../config.js";

export class Builder {
  private process: ChildProcess | null = null;
  private lastResult: BuildResult | null = null;
  private config: Config;

  constructor(config: Config) {
    this.config = config;
  }

  /** 执行 Taro 编译 */
  async build(env: "dev" | "prod" = "prod"): Promise<BuildResult> {
    if (this.process) {
      return { success: false, duration: null, timestamp: null, output: "", errors: ["编译正在进行中，请先取消或等待完成"], env };
    }

    const scriptName = env === "dev" ? "build:dev" : "build";
    const npm = this.config.npmPath;
    const startTime = Date.now();
    const output: string[] = [];
    const errors: string[] = [];

    return new Promise((resolve) => {
      this.process = spawn(npm, ["run", scriptName], {
        cwd: this.config.projectRoot,
        shell: true,
        env: { ...process.env, APP_ENV: env },
      });

      this.process.stdout?.on("data", (chunk: Buffer) => {
        const text = chunk.toString();
        output.push(text);
      });

      this.process.stderr?.on("data", (chunk: Buffer) => {
        output.push(chunk.toString());
      });

      this.process.on("close", (code: number | null) => {
        this.process = null;
        const duration = Date.now() - startTime;
        const fullOutput = output.join("");
        const parseErrors = code !== 0 ? this.extractErrors(fullOutput) : [];
        const result: BuildResult = {
          success: code === 0,
          duration,
          timestamp: new Date().toISOString(),
          output: fullOutput.slice(-20000),
          errors: code !== 0 ? [...parseErrors, `Exit code: ${code}`] : [],
          env,
        };
        this.lastResult = result;
        resolve(result);
      });

      this.process.on("error", (err: Error) => {
        this.process = null;
        const result: BuildResult = {
          success: false,
          duration: Date.now() - startTime,
          timestamp: new Date().toISOString(),
          output: output.join(""),
          errors: [`进程启动失败: ${err.message}`],
          env,
        };
        this.lastResult = result;
        resolve(result);
      });
    });
  }

  /** 终止正在运行的编译 */
  cancel(): boolean {
    if (!this.process) return false;
    try {
      // Windows: spawn 的子进程需要用 taskkill 杀进程树
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(this.process.pid!), "/T", "/F"], { shell: true });
      } else {
        this.process.kill("SIGTERM");
      }
      this.process = null;
      return true;
    } catch {
      return false;
    }
  }

  getLastResult(): BuildResult | null {
    return this.lastResult;
  }

  isRunning(): boolean {
    return this.process !== null;
  }

  /** 从编译输出中提取错误行 */
  private extractErrors(output: string): string[] {
    const lines = output.split("\n");
    return lines.filter((l) =>
      /\b(Error|Module not found|Failed|error[: ])\b/.test(l) &&
      !/warn/i.test(l)
    );
  }
}

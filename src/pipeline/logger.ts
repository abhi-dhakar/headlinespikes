type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

let activeLevel: Level = "info";

export function setLogLevel(level: Level): void {
  activeLevel = level;
}

/**
 * Tiny structured console logger — no runtime deps, cron-friendly output.
 * Format: `<ISO> <LEVEL> [pipeline:<scope>] message {data}`
 */
export function createLogger(scope: string) {
  const emit = (level: Level, message: string, data?: unknown) => {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[activeLevel]) return;
    const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} [pipeline:${scope}] ${message}`;
    const fn =
      level === "error"
        ? console.error
        : level === "warn"
          ? console.warn
          : console.log;
    if (data !== undefined) fn(line, typeof data === "string" ? data : JSON.stringify(data));
    else fn(line);
  };

  return {
    debug: (message: string, data?: unknown) => emit("debug", message, data),
    info: (message: string, data?: unknown) => emit("info", message, data),
    warn: (message: string, data?: unknown) => emit("warn", message, data),
    error: (message: string, data?: unknown) => emit("error", message, data),
  };
}

export type Logger = ReturnType<typeof createLogger>;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

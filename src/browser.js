import { existsSync } from "node:fs";
import path from "node:path";

// Prefer the pinned browser. Windows installations can also use an existing Edge.
export function browserOptions(chromium) {
  if (process.platform === "win32" && !existsSync(chromium.executablePath())) {
    const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA];
    if (roots.some((dir) => dir && existsSync(path.join(dir, "Microsoft/Edge/Application/msedge.exe"))))
      return { headless: true, channel: "msedge" };
  }
  return { headless: true };
}

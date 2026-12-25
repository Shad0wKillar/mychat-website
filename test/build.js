// Shared by the tests: a throwaway folder, and the build run into it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const root = join(import.meta.dirname, "..");

// Written out here on purpose. The app's packager uses exactly these names, so a changed name must fail.
export const installers = [
  "MyChat-win-x64.exe",
  "MyChat-win-arm64.exe",
  "MyChat-mac-arm64.dmg",
  "MyChat-mac-x64.dmg",
  "MyChat-linux-x86_64.AppImage",
  "MyChat-linux-arm64.AppImage",
  "MyChat-linux-amd64.deb",
  "MyChat-linux-arm64.deb",
  "MyChat-linux-x64.pacman",
  "MyChat-linux-aarch64.pacman",
];

export const inFolder = async (run) => {
  const folder = mkdtempSync(join(tmpdir(), "mychat-website-"));
  try {
    return await run(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

export const build = (out, env) =>
  spawnSync(process.execPath, [join(root, "build.mjs"), out], {
    encoding: "utf8",
    env: { ...process.env, VERCEL_PROJECT_PRODUCTION_URL: "", MYCHAT_RELEASES: "", ...env },
  });

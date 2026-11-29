import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

if (process.platform !== "win32") {
  throw new Error("Build the standalone agent on Windows using a Windows Node.js executable.");
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDirectory = path.join(projectRoot, "dist");
const downloadsDirectory = path.resolve(projectRoot, "..", "frontend", "public", "downloads");
const executablePath = path.join(downloadsDirectory, "UpdatePilot-Agent.exe");

fs.mkdirSync(distDirectory, { recursive: true });

await build({
  entryPoints: ["src/index.js"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/agent.cjs",
  absWorkingDir: projectRoot,
});

fs.writeFileSync(
  path.join(distDirectory, "sea-config.json"),
  `${JSON.stringify({
    main: "dist/agent.cjs",
    output: "dist/sea-prep.blob",
    disableExperimentalSEAWarning: true,
  }, null, 2)}\n`,
);

execFileSync(process.execPath, ["--experimental-sea-config", "dist/sea-config.json"], {
  cwd: projectRoot,
  stdio: "inherit",
});

fs.mkdirSync(downloadsDirectory, { recursive: true });
fs.copyFileSync(process.execPath, executablePath);

const executableRelativePath = path.relative(projectRoot, executablePath).split(path.sep).join("/");
execSync(
  `npx postject ${executableRelativePath} NODE_SEA_BLOB dist/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { cwd: projectRoot, stdio: "inherit" },
);

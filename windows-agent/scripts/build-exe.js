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

function stripAuthenticodeSignature(filePath) {
  const executable = fs.readFileSync(filePath);
  if (executable.readUInt16LE(0) !== 0x5a4d) {
    throw new Error("Cannot strip Authenticode signature: executable has no valid DOS header.");
  }

  const peOffset = executable.readUInt32LE(0x3c);
  if (executable.toString("ascii", peOffset, peOffset + 4) !== "PE\u0000\u0000") {
    throw new Error("Cannot strip Authenticode signature: executable has no valid PE header.");
  }

  const optionalHeaderOffset = peOffset + 24;
  const optionalHeaderSize = executable.readUInt16LE(peOffset + 20);
  const optionalHeaderMagic = executable.readUInt16LE(optionalHeaderOffset);
  const isPe32Plus = optionalHeaderMagic === 0x20b;
  if (!isPe32Plus && optionalHeaderMagic !== 0x10b) {
    throw new Error("Cannot strip Authenticode signature: executable has an unsupported PE format.");
  }

  const directoryCountOffset = optionalHeaderOffset + (isPe32Plus ? 108 : 92);
  const directoriesOffset = optionalHeaderOffset + (isPe32Plus ? 112 : 96);
  const securityDirectoryOffset = directoriesOffset + 4 * 8;
  if (
    executable.readUInt32LE(directoryCountOffset) <= 4 ||
    securityDirectoryOffset + 8 > optionalHeaderOffset + optionalHeaderSize
  ) {
    return;
  }

  const certificateOffset = executable.readUInt32LE(securityDirectoryOffset);
  const certificateSize = executable.readUInt32LE(securityDirectoryOffset + 4);
  if (certificateOffset === 0 && certificateSize === 0) return;
  if (certificateOffset === 0 || certificateSize === 0 || certificateOffset + certificateSize > executable.length) {
    throw new Error("Cannot strip Authenticode signature: certificate table is malformed.");
  }
  if (certificateOffset + certificateSize !== executable.length) {
    throw new Error("Cannot strip Authenticode signature: certificate table is not at the end of the executable.");
  }

  executable.writeUInt32LE(0, securityDirectoryOffset);
  executable.writeUInt32LE(0, securityDirectoryOffset + 4);
  fs.writeFileSync(filePath, executable.subarray(0, certificateOffset));
  console.log(`[build] Removed Authenticode certificate table (${certificateSize} bytes).`);
}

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
stripAuthenticodeSignature(executablePath);

const executableRelativePath = path.relative(projectRoot, executablePath).split(path.sep).join("/");
execSync(
  `npx postject ${executableRelativePath} NODE_SEA_BLOB dist/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { cwd: projectRoot, stdio: "inherit" },
);

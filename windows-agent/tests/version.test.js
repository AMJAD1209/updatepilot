import test from "node:test";
import assert from "node:assert/strict";
import { semverCompare } from "../src/utils/version.js";
import { buildUpgradeArgs, parseUpgradeOutput, validatePackageId } from "../src/updaters/winget.js";
import { parseWingetListOutput } from "../src/scanners/inventory.js";

test("version comparison handles numeric release segments", () => {
  assert.equal(semverCompare("1.9.0", "1.10.0"), -1);
  assert.equal(semverCompare("2.0.0", "2.0.0"), 0);
});

test("package IDs require a dotted publisher package identity", () => {
  assert.equal(validatePackageId("Microsoft.VisualStudioCode"), true);
  assert.equal(validatePackageId("calc.exe"), false);
  assert.equal(validatePackageId("Microsoft;rm -rf"), false);
});

test("WinGet upgrade output maps package ID separately from installed and available versions", () => {
  const packages = parseUpgradeOutput([
    "Name    Id       Version    Available    Source",
    "-------------------------------------------------",
    "Git     Git.Git  2.56.0.3   2.56.1       winget"
  ].join("\n"));
  assert.deepEqual(packages.get("git"), {
    packageId: "Git.Git",
    installedVersion: "2.56.0.3",
    availableVersion: "2.56.1"
  });
});

test("update command uses package ID and only pins a valid non-installed target", () => {
  const args = buildUpgradeArgs("Git.Git", "2.56.1", "2.56.0.3");
  assert.deepEqual(args, ["upgrade", "--id", "Git.Git", "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity", "--version", "2.56.1"]);
  const sameVersionArgs = buildUpgradeArgs("Git.Git", "2.56.0.3", "2.56.0.3");
  assert.equal(sameVersionArgs.includes("--version"), false);
});

test("WinGet list parser ignores progress spinners and preserves aligned columns", () => {
  const nameColumn = (value) => value.padEnd(60);
  const idColumn = (value) => value.padEnd(38);
  const versionColumn = (value) => value.padEnd(15);
  const output = [
    "-",
    `${nameColumn("Name")}${idColumn("Id")}${versionColumn("Version")}Source`,
    "-".repeat(118),
    `${nameColumn("7-Zip 24.08 (x64)")}${idColumn("7zip.7zip")}${versionColumn("24.08")}winget`,
    "\\",
    `${nameColumn("Microsoft Visual C++ 2015-2022 Redistributable (x64)")}${idColumn("Microsoft.VCRedist.2015+.x64")}${versionColumn("14.42.34438")}winget`,
    "|"
  ].join("\r\n");

  assert.deepEqual(parseWingetListOutput(output), [
    { displayName: "7-Zip 24.08 (x64)", packageId: "7zip.7zip", installedVersion: "24.08", source: "winget", matchStatus: "matched" },
    { displayName: "Microsoft Visual C++ 2015-2022 Redistributable (x64)", packageId: "Microsoft.VCRedist.2015+.x64", installedVersion: "14.42.34438", source: "winget", matchStatus: "matched" }
  ]);
});

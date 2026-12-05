// Usage: npm run release 0.1.2
// Sets the version everywhere, commits, tags v0.1.2 and pushes.
// GitHub Actions then builds the installer and publishes the release.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2]?.replace(/^v/, "");
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Usage: npm run release <major.minor.patch>   e.g. npm run release 0.1.2");
  process.exit(1);
}
const sh = (cmd) => execSync(cmd, { stdio: "inherit" });
if (execSync("git status --porcelain").toString().trim()) {
  console.error("Commit or stash your changes first; the release is built from what is pushed.");
  process.exit(1);
}

const edit = (file, fn) => writeFileSync(file, fn(readFileSync(file, "utf8")));
edit("package.json", (s) => s.replace(/"version": "[^"]+"/, `"version": "${version}"`));
// package-lock.json: the root entry and the "" package entry
edit("package-lock.json", (s) => {
  let n = 0;
  return s.replace(/"version": "[^"]+"/g, (m) => (n++ < 2 ? `"version": "${version}"` : m));
});
edit("src-tauri/tauri.conf.json", (s) => s.replace(/"version": "[^"]+"/, `"version": "${version}"`));
edit("src-tauri/Cargo.toml", (s) => s.replace(/^version = "[^"]+"/m, `version = "${version}"`));
sh("cargo update -p orbit --manifest-path src-tauri/Cargo.toml --offline || true");

sh("git add package.json package-lock.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock");
sh(`git commit -m "Release v${version}"`);
sh(`git tag v${version}`);
sh("git push");
sh(`git push origin v${version}`);
console.log(`\nv${version} pushed. GitHub builds it now (about 10–15 min): Actions tab → Release.`);

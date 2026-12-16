#!/usr/bin/env node
/* 子程序 1：发布戳 release.mjs
   给 version.json 盖上产物摘要（index.html / selftest.html 的 sha256）与部署元信息，
   顺带生成 MANIFEST.sha256。没有它，verify 就没法判断线上产物有没有被手改过。 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, opt, readText, sha256 } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const vjPath = path.join(root, "version.json");
const vj = JSON.parse(readText(root, "version.json"));
const html = readText(root, "index.html");
const self = readText(root, "selftest.html");

vj.artifact = "index.html";
vj.artifact_sha256 = sha256(html);
vj.selftest_sha256 = sha256(self);
vj.artifact_bytes = Buffer.byteLength(html);
vj.deploy = {
  mode: "static",
  lan: "任意静态服务器（node tools/serve.mjs / 同网段直连）",
  wan: "公网找房信令：https://ntfy.sh/<topic>（wghotel2<6位房间号>），进房后 WebRTC P2P 直连",
  fallback: "断网手工握手码（不依赖任何外部服务）",
};
fs.writeFileSync(vjPath, JSON.stringify(vj, null, 2) + "\n");

const list = fs
  .readdirSync(root)
  .filter((f) => fs.statSync(path.join(root, f)).isFile() && f !== "MANIFEST.sha256")
  .sort();
const rows = list.map((f) => {
  const h = crypto.createHash("sha256").update(fs.readFileSync(path.join(root, f))).digest("hex");
  return h + "  " + f;
});
fs.writeFileSync(path.join(root, "MANIFEST.sha256"), rows.join("\n") + "\n");

console.log("版本 " + vj.version + " 已盖章");
console.log("  index.html    " + vj.artifact_sha256 + " (" + vj.artifact_bytes + " 字节)");
console.log("  selftest.html " + vj.selftest_sha256);
console.log("  MANIFEST.sha256 列出 " + rows.length + " 个根文件");

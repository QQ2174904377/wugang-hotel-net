#!/usr/bin/env node
/* 子程序 7：并行编排 run-all.mjs
   四个子程序同时开跑（静态自检 / 策划书对账 / 公网信令 / 变异测试），
   收结果 → 落证据 docs/evidence/<id>.json → 写 docs/REPORT.md → 交给 progress.mjs 判有没有磨洋工。
   用法：node tools/run-all.mjs [--no-net] [--json] */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { ROOT, opt, readText, sha256 } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const noNet = !!opt(process.argv, "no-net", false);
const asJson = !!opt(process.argv, "json", false);
const tasks = JSON.parse(readText(root, "tools/tasks.json")).tasks.filter((t) => !(noNet && t.net));
const evDir = path.join(root, "docs", "evidence");
fs.mkdirSync(evDir, { recursive: true });

function artifactDigest() {
  /* 产物的「内容摘要」。刻意不用 mtime：换机器 / CI 全新 checkout 时 mtime 会全变，
     同一份证据会被误判成「原地打转」。 */
  let h = "";
  for (const f of ["index.html", "selftest.html"]) {
    try { h += sha256(fs.readFileSync(path.join(root, f))); } catch (e) { h += "missing"; }
  }
  return sha256(h);
}

function run(t) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(process.execPath, [path.join(root, "tools", t.id === "spec-audit" ? "spec-audit.mjs" : t.id + ".mjs"), "--root", root, "--json"], { cwd: root });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => {
      let data = null;
      try { data = JSON.parse(out); } catch (e) {}
      resolve({ t, code, data, err, startedAt, endedAt: Date.now() });
    });
  });
}

const results = await Promise.all(tasks.map(run));

const summary = [];
const histLines = [];
for (const r of results) {
  const rows = r.data ? (r.data.rows || []) : [];
  const pass = r.data ? (r.data.pass !== undefined ? r.data.pass : rows.filter((x) => x.ok).length) : 0;
  const fail = r.data ? (r.data.fail !== undefined ? r.data.fail : rows.filter((x) => !x.ok).length) : (r.data ? 0 : 1);
  const digest = sha256(JSON.stringify(rows.map((x) => (x.ok ? 1 : 0) + ":" + x.name)));
  const ev = {
    id: r.t.id, title: r.t.title, cmd: r.t.cmd,
    startedAt: r.t ? r.startedAt : 0, endedAt: r.endedAt, exitCode: r.code,
    pass, fail, digest, rows,
    knownGaps: r.data && r.data.known !== undefined ? r.data.known : 0,
    error: r.data ? null : (r.err || "子程序没有输出可解析的 JSON"),
  };
  fs.writeFileSync(path.join(evDir, r.t.id + ".json"), JSON.stringify(ev, null, 1) + "\n");
  histLines.push(JSON.stringify({ id: r.t.id, digest, ok: fail === 0 && r.code === 0, ts: r.endedAt, artifact: artifactDigest() }));
  summary.push(ev);
}
fs.appendFileSync(path.join(evDir, "history.jsonl"), histLines.join("\n") + "\n");

/* ---- docs/REPORT.md ---- */
const stamp = new Date().toISOString().replace("T", " ").slice(0, 19) + "Z";
const L = [];
L.push("# 并行自检报告（自动生成，勿手改）");
L.push("");
L.push("- 生成时间：" + stamp);
L.push("- Node：" + process.version);
L.push("- 仓库：" + root);
L.push("- 结论：" + (summary.every((s) => s.fail === 0 && s.exitCode === 0) ? "全部子程序 PASS" : "有子程序 FAIL，见下表"));
L.push("");
L.push("| 子程序 | PASS | FAIL | 退出码 | 证据摘要 (sha256 前 12) |");
L.push("| --- | --- | --- | --- | --- |");
for (const s of summary) L.push("| " + s.title + " | " + s.pass + " | " + s.fail + " | " + s.exitCode + " | " + s.digest.slice(0, 12) + " |");
const sa = summary.filter((s) => s.id === "spec-audit")[0];
if (sa && sa.knownGaps) {
  L.push("");
  L.push("> 策划书对账另记已登记缺口 " + sa.knownGaps + " 条（GAP*），原因见 `tools/known-gaps.json`；未登记缺口（GAP!）会让 spec-audit 非零退出。");
}
L.push("");
for (const s of summary) {
  const bad = (s.rows || []).filter((x) => !x.ok);
  L.push("## " + s.title + "（PASS " + s.pass + " / FAIL " + s.fail + "）");
  L.push("");
  if (s.error) L.push("- 错误：" + s.error);
  if (s.id === "spec-audit") {
    const spec = JSON.parse(fs.readFileSync(path.join(evDir, "spec-audit.json"), "utf8"));
    const rows = spec.rows || [];
    L.push("| 结论 | 策划书 | 条目 | 出货现状 |");
    L.push("| --- | --- | --- | --- |");
    for (const r of rows) L.push("| " + (r.ok ? "OK" : r.known ? "GAP*（已登记）" : "GAP!（未登记）") + " | " + r.spec + " | " + r.item + " | " + r.shipped + " |");
    L.push("");
    L.push("> GAP* 的缺口原因写在 `tools/known-gaps.json`；GAP! 会让 spec-audit 直接非零退出。");
  } else if (bad.length) {
    for (const b of bad) L.push("- FAIL：" + b.name + (b.extra ? "（" + b.extra + "）" : ""));
  } else {
    L.push("- 无 FAIL。");
  }
  L.push("");
}
fs.writeFileSync(path.join(root, "docs", "REPORT.md"), L.join("\n") + "\n");

/* ---- 交给 progress.mjs 复核 ---- */
const prog = spawn(process.execPath, [path.join(root, "tools", "progress.mjs"), "--root", root]);
const progCode = await new Promise((res) => prog.on("close", res));

const failed = summary.filter((s) => s.fail > 0 || s.exitCode !== 0);
if (asJson) {
  process.stdout.write(JSON.stringify({ ok: failed.length === 0 && progCode === 0, summary: summary.map((s) => ({ id: s.id, pass: s.pass, fail: s.fail, exitCode: s.exitCode, digest: s.digest })), progressExit: progCode }, null, 1));
} else {
  console.log("== run-all · 并行跑完 " + summary.length + " 个子程序 ==");
  for (const s of summary) console.log((s.fail === 0 && s.exitCode === 0 ? "PASS " : "FAIL ") + s.title + "  PASS " + s.pass + " / FAIL " + s.fail + "  摘要 " + s.digest.slice(0, 12));
  console.log("报告已写入 docs/REPORT.md；证据在 docs/evidence/");
}
process.exit(failed.length === 0 && progCode === 0 ? 0 : 1);

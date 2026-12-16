#!/usr/bin/env node
/* 子程序 6：反磨洋工进度账本 progress.mjs
   它不看「谁说自己做完了」，只看证据：docs/evidence/<id>.json 是 run-all 跑出来的真实结果。
   六条判据，任一命中就 STALL（非零退出）：
     1 没证据           —— 任务在账本里，却没有任何证据文件
     2 空跑             —— pass + fail = 0，说明什么都没验
     3 红着             —— 证据里有 FAIL
     4 证据过期         —— 证据早于产物（index.html / selftest.html）的修改时间
     5 超时未复跑       —— 距上次证据超过 staleAfterH 小时
     6 原地打转         —— 连续 ≥3 次证据摘要完全相同，且期间产物内容变过（改是改了、验的还是老结果）
   用法：node tools/progress.mjs [--check] [--json] */
import fs from "node:fs";
import path from "node:path";
import { ROOT, opt, readText, sha256 } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const asJson = !!opt(process.argv, "json", false);
const tasks = JSON.parse(readText(root, "tools/tasks.json")).tasks;
const evDir = path.join(root, "docs", "evidence");
const histFile = path.join(evDir, "history.jsonl");
const hist = fs.existsSync(histFile)
  ? fs.readFileSync(histFile, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean)
  : [];

const artifacts = ["index.html", "selftest.html"].map((f) => {
  try { return fs.statSync(path.join(root, f)).mtimeMs; } catch (e) { return 0; }
});
const newestArtifact = Math.max(0, ...artifacts);
const now = Date.now();

const out = [];
const rows = [];
let stalls = 0;

for (const t of tasks) {
  const f = path.join(evDir, t.id + ".json");
  const problems = [];
  let ev = null;
  if (!fs.existsSync(f)) {
    problems.push("无证据");
  } else {
    ev = JSON.parse(fs.readFileSync(f, "utf8"));
    if ((ev.pass || 0) + (ev.fail || 0) === 0) problems.push("空跑 checks=0");
    if (ev.fail > 0) problems.push("红着 FAIL=" + ev.fail);
    if (ev.endedAt && ev.endedAt < newestArtifact) problems.push("证据早于产物（产物改过没重跑）");
    const ageH = ev.endedAt ? (now - ev.endedAt) / 3600000 : 999;
    if (ageH > (t.staleAfterH || 24)) problems.push("超时未复跑 " + ageH.toFixed(1) + "h");
    const mine = hist.filter((h) => h.id === t.id);
    if (mine.length >= 3) {
      const tail = mine.slice(-3);
      const sameDigest = tail[0].digest === tail[1].digest && tail[1].digest === tail[2].digest;
      const artifactMoved = new Set(tail.map((h) => h.artifact ? h.artifact : "mtime:" + (h.artifactMtime || 0))).size > 1;
      if (sameDigest && artifactMoved) problems.push("原地打转：产物改过，连续 3 次证据摘要却一模一样");
    }
  }
  const ok = problems.length === 0;
  if (!ok) stalls++;
  rows.push({ id: t.id, title: t.title, ok, pass: ev ? ev.pass : 0, fail: ev ? ev.fail : 0, ageH: ev && ev.endedAt ? +((now - ev.endedAt) / 3600000).toFixed(2) : null, digest: ev ? ev.digest : null, problems });
  out.push((ok ? "OK   " : "STALL") + "  " + t.id.padEnd(11) + " " + t.title +
    (ev ? "  PASS " + ev.pass + " / FAIL " + ev.fail + "  证据 " + (ev.digest || "").slice(0, 10) : "") +
    (ok ? "" : "  ← " + problems.join("；")));
}
out.push(stalls === 0 ? "结论：全部任务有据可查，未发现磨洋工。" : "结论：" + stalls + " 项 STALL —— 先补证据或重跑，不许口头交差。");

if (asJson) {
  process.stdout.write(JSON.stringify({ stalls, rows }, null, 1));
} else {
  process.stdout.write("== progress · 任务账本 ==" + "\n" + out.join("\n") + "\n");
}
process.exit(stalls ? 1 : 0);

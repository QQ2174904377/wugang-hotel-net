#!/usr/bin/env node
/* 子程序 5：变异测试 mutation.mjs —— 自检的自检
   做法：把仓库复制到临时目录 → 注入一个已知缺陷 → 跑 verify.mjs → 必须 FAIL，
   而且必须是「针对该缺陷的那条断言」报 FAIL（不是被别的检查顺带扫到）。
   如果哪条变异没被抓到，说明自检是摆设（磨洋工）—— 这里退出码非零。
   用法：node tools/mutation.mjs [--json] */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, opt, readText, emit } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const asJson = !!opt(process.argv, "json", false);

const MUTATIONS = [
  { id: "css-sticky", why: "把 overflow-x:clip 改回 hidden（v3.4.0 的吸顶根因）", from: "overflow-x:clip", to: "overflow-x:hidden", expect: /overflow-x/ },
  { id: "version-drift", why: "meta version 掉回 3.4.0", from: '<meta name="version" content="3.5.0">', to: '<meta name="version" content="3.4.0">', expect: /meta version/ },
  { id: "ap-drift", why: "AP_PER_ROUND 从 5 漂到 12（V4.1 的数字，2D 版不该出现）", from: "var AP_PER_ROUND=5;", to: "var AP_PER_ROUND=12;", expect: /行动点/ },
  { id: "wallcap-regress", why: "AI 上墙额度回退到 7 条（v3.4.0 前的毛病）", from: "DG.WALL_CAP = 2;", to: "DG.WALL_CAP = 7;", expect: /WALL_CAP/ },
  { id: "kill-signal", why: "把公网信令 SIG 清空（联机找房直接瘫痪）", from: 'var SIG = "https://ntfy.sh/";', to: 'var SIG = "";', expect: /SIG/ },
  {
    id: "hollow-selftest", why: "把自检页的一条断言换成空调用（掏空自检）",
    from: '  line("版本号与 meta 一致"', to: '  void("版本号与 meta 一致"',
    file: "selftest.html", expect: /断言调用数/,
  },
];

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "wg-mut-"));
const rows = [];

for (const m of MUTATIONS) {
  const dir = path.join(tmpBase, m.id);
  fs.cpSync(root, dir, {
    recursive: true,
    filter: (src) => !/[\\/](\.git|node_modules|docs[\\/]evidence)([\\/]|$)/.test(src),
  });
  const file = m.file || "index.html";
  const p = path.join(dir, file);
  const src = readText(dir, file);
  if (src.indexOf(m.from) === -1) {
    rows.push({ name: "[" + m.id + "] " + m.why, ok: false, extra: "变异锚点在源码里找不到，变异未生效" });
    continue;
  }
  fs.writeFileSync(p, src.split(m.from).join(m.to));

  const r = spawnSync(process.execPath, [path.join(dir, "tools", "verify.mjs"), "--root", dir, "--json"], { encoding: "utf8" });
  let detail = null;
  try { detail = JSON.parse(r.stdout); } catch (e) { detail = null; }
  const fails = detail ? detail.rows.filter((x) => !x.ok).map((x) => x.name) : [];
  const caught = r.status !== 0;
  const byTarget = fails.some((n) => m.expect.test(n));
  rows.push({
    name: "[" + m.id + "] " + m.why,
    ok: caught && byTarget,
    extra: caught
      ? (byTarget ? "被目标断言抓到：" + fails.find((n) => m.expect.test(n)) : "FAIL 了，但不是目标断言：" + fails.slice(0, 2).join(" / "))
      : "没抓到（verify 仍 PASS）—— 自检有洞",
  });
}

try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch (e) {}

process.exit(emit(rows, asJson, "mutation · 注入 " + MUTATIONS.length + " 个缺陷，看自检抓不抓得到") ? 1 : 0);

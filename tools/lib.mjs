/* 雾港旅馆 · 子程序公共库（ESM，Node 18+）
   —— 只读仓库产物，不改动游戏本体。 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const NODE = process.version;

/* 取命令行选项：--name value / --flag */
export function opt(argv, name, dflt) {
  const i = argv.indexOf("--" + name);
  if (i === -1) return dflt;
  const v = argv[i + 1];
  return v === undefined || String(v).startsWith("--") ? true : v;
}

export function readText(root, rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}
export function exists(root, rel) {
  return fs.existsSync(path.join(root, rel));
}
export function sha256(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

/* 把 index.html 里的 <script> 块逐块切出来（行号从 0 计） */
export function scriptBlocks(html) {
  const lines = html.split("\n");
  const out = [];
  let start = -1;
  lines.forEach((l, i) => {
    const t = l.trim();
    if (t === "<script>") start = i;
    else if (t === "</script>" && start >= 0) {
      out.push({ from: start + 1, to: i - 1, body: lines.slice(start + 1, i).join("\n") });
      start = -1;
    }
  });
  return out;
}

/* 抽出 index.html 的数据段（第 2、3 个 script 块：纯 var 声明，不碰 DOM），
   丢进 vm 跑一遍，拿到 NODES / CLUES / AREAS / ROLES / ENDINGS / RULES 真表。
   这样审计读的是「出货代码里的数据」，不是文档里抄的数字。 */
export function loadData(root = ROOT) {
  const html = readText(root, "index.html");
  const blocks = scriptBlocks(html);
  const dataSrc = blocks.slice(1, 3).map((b) => b.body).join("\n");
  const box = { console };
  box.window = box;
  vm.createContext(box);
  vm.runInContext(
    dataSrc +
      "\n;globalThis.__T={AREAS:AREAS,NODES:NODES,CLUES:CLUES,ROLES:ROLES,ENDINGS:ENDINGS," +
      "RULES:RULES,LEVELS:LEVELS,HOOKS:HOOKS,PUSHES:PUSHES,EVENTS:EVENTS,MISLEAD:MISLEAD," +
      "TIMELINE:TIMELINE,VERSION:VERSION,AP_PER_ROUND:AP_PER_ROUND,VERSION_DATE:VERSION_DATE};",
    box,
    { timeout: 5000 }
  );
  return box.__T;
}

/* 断言收集器：PASS/FAIL 一目了然，退出码由 fail() 决定 */
export function makeChecker() {
  const rows = [];
  const c = {
    rows,
    ok(name, cond, extra) {
      rows.push({ name, ok: !!cond, extra: extra === undefined ? "" : String(extra) });
      return !!cond;
    },
    eq(name, got, want) {
      return c.ok(name, got === want, "got=" + got + " want=" + want);
    },
    pass() {
      return rows.filter((r) => r.ok).length;
    },
    fail() {
      return rows.filter((r) => !r.ok).length;
    },
    report(title) {
      const out = ["== " + title + " =="];
      for (const r of rows) {
        out.push((r.ok ? "PASS  " : "FAIL  ") + r.name + (r.extra ? "  · " + r.extra : ""));
      }
      out.push("合计 PASS " + c.pass() + " / FAIL " + c.fail());
      return out.join("\n");
    },
  };
  return c;
}

/* 统一输出：--json 给编排器读，默认给人读 */
export function emit(rows, json, title) {
  const pass = rows.filter((r) => r.ok).length;
  const fail = rows.length - pass;
  if (json) {
    process.stdout.write(JSON.stringify({ title, pass, fail, rows }, null, 1));
  } else {
    const out = ["== " + title + " =="];
    for (const r of rows) out.push((r.ok ? "PASS  " : "FAIL  ") + r.name + (r.extra ? "  · " + r.extra : ""));
    out.push("合计 PASS " + pass + " / FAIL " + fail);
    process.stdout.write(out.join("\n") + "\n");
  }
  return fail;
}

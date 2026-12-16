#!/usr/bin/env node
/* 子程序 2：静态自检 verify.mjs
   用法：node tools/verify.mjs [--root 目录] [--json]
   只管「静态可判」的事：单文件约束、版本一致、口径回归、数据表规模、自检页断言数。
   运行时断言（判定 12 条、机器人八条禁令等）由 selftest.html 在浏览器里跑。 */
import path from "node:path";
import { ROOT, opt, readText, exists, sha256, scriptBlocks, loadData, makeChecker, emit } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const asJson = !!opt(process.argv, "json", false);
const c = makeChecker();

/* 1. 产物文件齐全 */
for (const f of ["index.html", "selftest.html", "404.html", "version.json", "README.md", "DECISIONS.md", "UNIMPLEMENTED.md"]) {
  c.ok("必需文件存在：" + f, exists(root, f));
}

const html = readText(root, "index.html");
const self = readText(root, "selftest.html");
const vj = JSON.parse(readText(root, "version.json"));
const d = loadData(root);

/* 2. 版本号四处一致：meta / VERSION 常量 / selftest meta / version.json */
const metaV = (html.match(/<meta name="version" content="([^"]+)">/) || [])[1];
const selfV = (self.match(/<meta name="version" content="([^"]+)">/) || [])[1];
c.eq("index.html meta version === VERSION 常量", metaV, d.VERSION);
c.eq("selftest.html meta version === VERSION 常量", selfV, d.VERSION);
c.eq("version.json.version === VERSION 常量", vj.version, d.VERSION);
c.eq("version.json.entry 指向 index.html", vj.entry, "index.html");

/* 3. 数据表规模（读的是出货代码里的真表，不是文档抄数） */
c.eq("20 个区域（策划书 4.4 二十区）", d.AREAS.length, 20);
c.eq("120 个可交互节点（策划书 5.3 / 节点总表）", d.NODES.length, 120);
c.eq("24 条关键线索（策划书 7.1）", d.CLUES.length, 24);
c.eq("8 名角色", d.ROLES.length, 8);
c.eq("5 个结局（策划书 8.3）", Object.keys(d.ENDINGS).length, 5);
c.eq("4 档难度判定表", Object.keys(d.RULES).length, 4);
c.eq("每人每轮 5 点行动点（V3.0 口径）", d.AP_PER_ROUND, 5);

/* 4. 单文件约束：无外链脚本 / 样式 / 字体 / 图片 / iframe */
c.ok("无 <script src>", !/<script[^>]+src=/.test(html));
c.ok("无 <link rel=\"stylesheet\">", !/<link[^>]+stylesheet/.test(html));
c.ok("无 @import", html.indexOf("@import") === -1);
c.ok("无 <iframe>", html.indexOf("<iframe") === -1);
const urls = html.match(/https?:\/\/[^"' <)]+/g) || [];
c.ok("index.html 外链只有一个，且是公网信令 ntfy.sh", urls.length === 1 && urls[0] === "https://ntfy.sh/", urls.join(","));

/* 5. 单机零请求 / 联机只有信令：fetch 不得出现；XHR、EventSource 只允许出现在信令块 */
c.eq("index.html 中 fetch( 出现次数", (html.match(/fetch\(/g) || []).length, 0);
const netBlockHit = (html.match(/var SIG = "https:\/\/ntfy\.sh\/";/) || []).length;
c.eq("信令常量 SIG 保留（公网连接功能）", netBlockHit, 1);
const xhrCount = (html.match(/XMLHttpRequest/g) || []).length;
c.ok("XMLHttpRequest 只用于信令（≤2 处）", xhrCount <= 2, "xhr=" + xhrCount);
c.ok("EventSource 只用于信令（=1 处）", (html.match(/EventSource/g) || []).length === 1);
c.ok("保留断网手工握手码兜底", html.indexOf("手工握手码") !== -1);
c.ok("iceServers 为空：直连不走 STUN/TURN", html.indexOf("iceServers: []") !== -1);

/* 6. v3.4.0 / v3.5.0 回归口径，防回退 */
c.ok("sticky 根因修复：overflow-x:clip 在", html.indexOf("overflow-x:clip") !== -1);
c.ok("sticky 根因修复：overflow-x:hidden 不在", html.indexOf("overflow-x:hidden") === -1);
c.ok("点数口径：无「注定有约 10%」旧文案", html.indexOf("注定有约 10%") === -1);
c.ok("点数口径：写明 125 点总需求", html.indexOf("125 点") !== -1);
c.ok("AI 上墙额度 WALL_CAP = 2", html.indexOf("DG.WALL_CAP = 2;") !== -1);
c.ok("弃权独立判定 noAccuse 在", html.indexOf("noAccuse") !== -1);
c.ok("设置页无硬编码 value=\"8\" selected", html.indexOf('value="8" selected') === -1);

/* 7. 纯 ES5：不出 ES6 语法（let/const/箭头函数/模板串），旧机也能跑 */
const js = scriptBlocks(html).map((b) => b.body).join("\n");
c.ok("游戏脚本为纯 ES5（无 let/const/=>）", !/\b(let|const) |=>/.test(js) && js.indexOf("`") === -1);

/* 8. 自检页断言条数：每个 line(...) 调用是一条断言 */
const lineCalls = (self.match(/(^|[\s(;])line\(/g) || []).length;
c.ok("selftest.html 断言调用数 = 174（v3.5.0 基线）", lineCalls === 174, "line(=" + lineCalls);
c.ok("selftest.html 含 v3.5.0 回归节", /10\.\s*v3\.5\.0|v3\.5\.0 回归/.test(self));
c.ok("selftest.html 自跑出货脚本（内联 index.html 脚本块）", self.indexOf("overflow-x:clip") !== -1);

/* 9. 产物摘要与 version.json 对齐（发布时由 release 写入） */
const digest = sha256(html);
if (vj.artifact_sha256) {
  c.eq("index.html sha256 与 version.json.artifact_sha256 一致", digest, vj.artifact_sha256);
} else {
  c.ok("version.json 记录 artifact_sha256（缺失只提示，不判死）", true, "缺：请跑 node tools/release.mjs");
}

process.exit(emit(c.rows, asJson, "verify · " + path.basename(root) + " · v" + d.VERSION) ? 1 : 0);

#!/usr/bin/env node
/* 子程序 4：策划书对账 spec-audit.mjs
   拿两份策划书（V3.0 手机版已落地 / V4.1 三维重构版）的硬指标，逐条对出货代码。
   三类结论：
     [OK  ] 已落地
     [GAP*] 缺口，但已在 tools/known-gaps.json 登记（写明原因）
     [GAP!] 缺口且未登记 —— 说明要么退化、要么有人在磨洋工，退出码非零
   用法：node tools/spec-audit.mjs [--json] */
import fs from "node:fs";
import path from "node:path";
import { ROOT, opt, readText, loadData } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const asJson = !!opt(process.argv, "json", false);
const html = readText(root, "index.html");
const d = loadData(root);
const has = (re) => re.test(html);

const gapsFile = path.join(root, "tools", "known-gaps.json");
const known = fs.existsSync(gapsFile) ? JSON.parse(fs.readFileSync(gapsFile, "utf8")).gaps : [];
const isKnown = (spec, item) => known.some((g) => g.spec === spec && g.item === item);

const rows = [];
function row(spec, item, shipped, ok) {
  const gapKnown = !ok && isKnown(spec, item);
  rows.push({ spec, item, shipped, ok: !!ok, known: gapKnown, unregistered: !ok && !gapKnown });
}

/* ---- V3.0（手机浏览器 · 单页应用）---- */
row("V3.0 1.2", "人数 6 / 7 / 8 + AI 补位", "设置页三档人数，其余席位 AI 补位", has(/6\s*人/) && has(/7\s*人/) && has(/8\s*人/) && has(/AI 补位/));
row("V3.0 1.2", "20 个区域", d.AREAS.length + " 个", d.AREAS.length === 20);
row("V3.0 1.2", "120 个可交互对象", d.NODES.length + " 个", d.NODES.length === 120);
row("V3.0 7.1", "24 条关键线索", d.CLUES.length + " 条", d.CLUES.length === 24);
row("V3.0 8.3", "5 个结局", Object.keys(d.ENDINGS).length + " 个", Object.keys(d.ENDINGS).length === 5);
row("V3.0 8.2", "4 档难度判定", Object.keys(d.RULES).length + " 档", Object.keys(d.RULES).length === 4);
row("V3.0 5.2", "每人每轮 5 AP", d.AP_PER_ROUND + " AP", d.AP_PER_ROUND === 5);
row("V3.0 5.1", "4 轮探索 + 4 场会议 + 走廊时间", has(/meet1/) && has(/explore4/) && has(/走廊/), has(/meet1/) && has(/explore4/) && has(/走廊/));
row("V3.0 5.10", "位置信息差 / 行踪记录 / 目击提示", "同区域推送与足迹记录", has(/目击|行踪|足迹/));
row("V3.0 5.6", "暗点系统（凶手主动操作）", has(/暗点/) ? "已接：擦除 / 伪造 / 雇佣" : "未实现：index.html 无「暗点」字样，UNIMPLEMENTED.md 也未登记", has(/暗点/));
row("V3.0 5.3", "三种证据状态（持有 / 上墙 / 推知）", "团队已知 = 持有 + 上墙 + 推送", has(/团队已知/) && has(/上墙/));
row("V3.0 11.1", "纯前端单文件（内联 CSS/JS，ES5）", "单个 index.html，无构建依赖", has(/var CSS = \[/) && !/\b(let|const) |=>/.test(html));
row("V3.0 13.6", "局域网直连 / 联机", "WebRTC DataChannel + 6 位房间号", has(/RTCPeerConnection/) && has(/createDataChannel/));
row("V3.0 13.6", "零服务器部署（公网信令仅握手）", "ntfy.sh 转发 SDP，对局数据 P2P", has(/https:\/\/ntfy\.sh\//) && has(/iceServers: \[\]/));

/* ---- V4.1（三维重构修订版）---- */
const v41 = [
  ["V4.1 1.2", "480 个可交互实体", d.NODES.length + " 个（八分之一）"],
  ["V4.1 1.3 / 5.2", "每轮 12 AP、八人共 384 点", d.AP_PER_ROUND + " AP × 8 人 × 4 轮 = " + d.AP_PER_ROUND * 8 * 4 + " 点"],
  ["V4.1 2.4", "四套变体真相（锚 / 药 / 钥匙 / 潮）", has(/变体/) ? "有" : "单一真相"],
  ["V4.1 2.6", "关键物证载体轮换", has(/载体轮换/) ? "有" : "固定载体"],
  ["V4.1 3.12", "8 个三维化身（29k–34k 面 / 428 条动画）", "无 3D 资产"],
  ["V4.1 4.2", "16.8m 层高 / 1,600㎡ 可行走 / 20 区坐标表", "二维区域卡（沿用同一套 20 区编号）"],
  ["V4.1 4.7 / 6", "10 米 3D 空间语音 / 会议麦序 / 八种互动", "文字会议 + 90 秒走廊私聊"],
  ["V4.1 3.13", "压力破绽系统（Tell System）", "无（2D 界面不可落地）"],
  ["V4.1 13", "专用服务器权威同步 / 128 位种子", "房主权威星型 P2P，种子本地生成"],
];
for (const [spec, item, shipped] of v41) row(spec, item, shipped, false);

const v3rows = rows.filter((r) => r.spec.startsWith("V3.0"));
const v41rows = rows.filter((r) => r.spec.startsWith("V4.1"));
const unreg = rows.filter((r) => r.unregistered);

if (asJson) {
  process.stdout.write(JSON.stringify({
    title: "spec-audit", rows,
    pass: rows.filter((r) => r.ok).length,
    fail: unreg.length,
    v3ok: v3rows.filter((r) => r.ok).length, v3all: v3rows.length,
    v41ok: v41rows.filter((r) => r.ok).length, v41all: v41rows.length,
    known: rows.filter((r) => r.known).length, unregistered: unreg.map((r) => r.spec + " " + r.item),
  }, null, 1));
} else {
  const out = ["== 策划书对账 =="];
  for (const r of rows) {
    const tag = r.ok ? "[OK  ]" : r.known ? "[GAP*]" : "[GAP!]";
    out.push(tag + " " + r.spec + "  " + r.item + "  →  " + r.shipped);
  }
  out.push("V3.0 手机版硬指标：" + v3rows.filter((r) => r.ok).length + "/" + v3rows.length + " 已落地");
  out.push("V4.1 三维重构硬指标：" + v41rows.filter((r) => r.ok).length + "/" + v41rows.length + " 已落地（差距登记在 UNIMPLEMENTED.md / DECISIONS.md / tools/known-gaps.json）");
  out.push("已登记缺口 " + rows.filter((r) => r.known).length + " 条 / 未登记缺口 " + unreg.length + " 条");
  process.stdout.write(out.join("\n") + "\n");
}
process.exit(unreg.length ? 1 : 0);

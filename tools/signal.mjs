#!/usr/bin/env node
/* 子程序 3：公网信令连通性 signal.mjs
   联机找房这一段依赖公开中继 ntfy.sh：房主订阅 topic(wghotel2+房间号)，双方互换 SDP 后进 P2P。
   这里用 Node 原样走一遍那条路：POST 一条握手报文 → 从 topic 里读回来。
   只验证「信令路通不通」，不冒充浏览器 WebRTC；真正的 P2P 由 selftest.html + 真机联机验证。
   用法：node tools/signal.mjs [--timeout 10000] [--json] */
import { ROOT, opt, readText, makeChecker, emit } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const asJson = !!opt(process.argv, "json", false);
const timeoutMs = Number(opt(process.argv, "timeout", 9000)) || 9000;
const SIG = "https://ntfy.sh/";
const c = makeChecker();
const html = readText(root, "index.html");

/* 0. 先确认出货代码里信令那一段还在，且 topic 规则与这里一致 */
c.ok("出货脚本含信令前缀 wghotel2", html.indexOf('"wghotel2"') !== -1);
c.ok("出货脚本含握手报文类型 hi / of / an", /t: ?"hi"/.test(html) && /t: ?"of"/.test(html) && /t: ?"an"/.test(html));

/* 1. 造一个 6 位房间号 + topic（与 index.html 的 genRoom / roomTopic 同规则） */
const room = String(100000 + Math.floor(Math.random() * 900000));
const topic = "wghotel2" + room;
const gid = "probe" + Math.random().toString(36).slice(2, 8);
const payload = JSON.stringify({ t: "hi", gid: gid, name: "signal-selftest" });

const t0 = Date.now();
let sent = false, err = "";
for (let attempt = 1; attempt <= 3 && !sent; attempt++) {
  try {
    const r = await fetch(SIG + topic, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: payload,
    });
    sent = r.ok;
    if (!r.ok) err = "POST " + r.status;
  } catch (e) {
    err = String(e && e.message ? e.message : e) + "（第 " + attempt + " 次）";
  }
  if (!sent) await new Promise((res) => setTimeout(res, 500));
}
c.ok("向公开中继投递握手报文（POST " + SIG + topic + "）", sent, err);

/* 2. 用 SSE 同样的读法把历史读回来：/json?poll=1&since=60s */
let got = null;
if (sent) {
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(SIG + topic + "/json?poll=1&since=60s", { headers: { Accept: "application/x-ndjson" } });
      const text = await r.text();
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        let m = null;
        try { m = JSON.parse(line); } catch (e) { continue; }
        if (m && m.event === "message" && typeof m.message === "string" && m.message.indexOf(gid) !== -1) {
          got = JSON.parse(m.message);
          break;
        }
      }
    } catch (e) {
      err = String(e && e.message ? e.message : e);
    }
    if (got) break;
    await new Promise((res) => setTimeout(res, 600));
  }
}
const rtt = Date.now() - t0;
c.ok("中继把同一条报文原样送回（topic 隔离、无串房）", !!got, got ? "rtt " + rtt + "ms" : err || "超时未取回");
c.eq("回读报文类型不变", got && got.t, "hi");
c.eq("回读报文 gid 不变", got && got.gid, gid);

/* 3. 没被投递的 topic 不该有报文（验证 topic 就是房间隔离边界） */
let clean = false;
try {
  const other = "wghotel2" + String(100000 + Math.floor(Math.random() * 900000));
  const r = await fetch(SIG + other + "/json?poll=1&since=60s");
  const text = await r.text();
  clean = text.split("\n").every((l) => !l.trim() || (JSON.parse(l).event !== "message"));
} catch (e) {
  clean = false;
}
c.ok("陌生 topic 里取不到别人的报文（房间号即隔离键）", clean);

process.exit(emit(c.rows, asJson, "signal · ntfy.sh 公网信令往返") ? 1 : 0);

#!/usr/bin/env node
/* 子程序 8：局域网静态服务 serve.mjs
   在任意一台机器上把仓库根目录挂成静态站点：同网段的人打开 http://<本机IP>:8080/ 就能进游戏。
   它只解决「把页面递出去」；联机对局本身走 WebRTC 直连，找房那一步仍靠公网信令或手工握手码。
   用法：node tools/serve.mjs [--port 8080] */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { ROOT, opt } from "./lib.mjs";

const root = opt(process.argv, "root", ROOT);
const port = Number(opt(process.argv, "port", 8080)) || 8080;
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".css": "text/css; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  let rel = decodeURIComponent(url === "/" ? "/index.html" : url);
  const file = path.join(root, path.normalize(rel).replace(/^(\.\.[\\/])+/, ""));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const nf = path.join(root, "404.html");
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(fs.existsSync(nf) ? fs.readFileSync(nf) : "404");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, "0.0.0.0", () => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) if (ni.family === "IPv4" && !ni.internal) ips.push(ni.address);
  }
  console.log("雾港旅馆 · 局域网静态服务已启动");
  console.log("  本机：      http://localhost:" + port + "/");
  for (const ip of ips) console.log("  同网段：    http://" + ip + ":" + port + "/");
  console.log("  自检页：    http://localhost:" + port + "/selftest.html");
  console.log("联机提示：房主开房 → 房间号 → 朋友输号进房；找房走 ntfy.sh 公网信令，连上后 P2P 直连，");
  console.log("          完全断网时改用入口里的「手工握手码」，不依赖任何外部服务。");
});

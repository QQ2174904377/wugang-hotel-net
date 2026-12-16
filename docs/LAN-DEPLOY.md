# 局域网 / 公网联机部署与排查

## 1. 三条路径，各管一段

| 段落 | 走什么 | 谁来验 |
| --- | --- | --- |
| 把页面递到每个人手上 | 任意静态托管：GitHub Pages / `node tools/serve.mjs` / 内网 nginx | 打开首页能看到标题页 |
| 凭 6 位房间号找到对方（只握手） | 公网信令 `https://ntfy.sh/wghotel2<房间号>`，双方互换 hi / of / an 三段报文 | `node tools/signal.mjs`（实测往返、topic 隔离） |
| 对局数据 | WebRTC DataChannel，`iceServers: []`，两台设备直连 | 真机联机 + `selftest.html` |

断网 / 中转不可用时走**手工握手码**：房主出邀请码 → 对方粘入得回应码 → 回传后房主粘入即连通；这条路不碰任何外部服务。

## 2. 局域网部署（同一 WiFi / 热点）

```bash
node tools/serve.mjs --port 8080
# 本机：      http://localhost:8080/
# 同网段：    http://192.168.x.x:8080/     ← 发给朋友这一条
# 自检页：    http://localhost:8080/selftest.html
```

要让同网段的人互相发现，路由器需允许终端互访（部分公共 WiFi 开了 AP 隔离，会把两台设备隔成两个孤岛——此时 WebRTC 直连与信令都通，但页面本身要各自能打开，所以别只靠一台机器托管页面，或者让每个人都用 Pages 链接）。

## 3. 公网部署（GitHub Pages）

仓库 Settings → Pages → Source: Deploy from a branch → `main` / `(root)`。纯静态，无构建步骤，推送即生效：

- 游戏：`https://<user>.github.io/<repo>/`
- 自检：`https://<user>.github.io/<repo>/selftest.html`（页尾显示 `PASS n / FAIL 0`）

## 4. 公网连接保留了什么

- `var SIG = "https://ntfy.sh/"`：找房阶段的公开中继，只在联机模式启用；`signal.mjs` 每次自检会实测「投递 → 读回 → 陌生 topic 取不到」。
- 前缀 `wghotel2` + 6 位房间号 = topic；`since` 参数挡掉历史重放，避免收到上一局的敲门。
- `iceServers: []`：不经过 STUN/TURN。「同一 WiFi 才能连上」是设计选择，不是配置遗漏。
- 手工握手码：`pack()` 把 SDP 压成可复制的短码，完全不依赖第三方。

换自建信令：把 `index.html` 里的 `var SIG = "https://ntfy.sh/";` 指向自己的 ntfy 实例，然后 `node tools/run-all.mjs`——`verify.mjs` 会检查「外链只有一个且是信令」，`mutation.mjs` 会检查删掉信令能不能被抓到。

## 5. 排查表

| 现象 | 先看哪儿 |
| --- | --- |
| 朋友打不开页面 | 是否同一网段？服务是否只绑了 127.0.0.1（`serve.mjs` 绑 0.0.0.0）？ |
| 输房间号一直「没找到这个房间」 | 跑 `node tools/signal.mjs`；信令不通就用「手工握手码」 |
| 进房后卡住 | 两台设备是否同一网段（`iceServers: []` 意味着无 NAT 穿透）；试热点直连 |
| 页面白屏 | 打开 `/selftest.html` 看是不是产物问题；刷新后入口有「继续上一局 / 重新载入 / 回首页」兜底 |
| 修改了 index.html 但自检还是老结果 | `progress.mjs` 会判「证据早于产物」，重跑 `node tools/run-all.mjs` |

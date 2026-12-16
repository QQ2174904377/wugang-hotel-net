# 雾港旅馆 · 联机部署版（wugang-hotel-net）

8 人 92 分钟近海旅馆推理局，单文件网页游戏。本仓库是 [QQ2174904377/wugang-hotel](https://github.com/QQ2174904377/wugang-hotel) 3.5.0 的**部署与验收仓库**：
游戏产物一个字没改（sha256 与上游一致），换的是「怎么把它发出去、怎么证明它没坏」。

- 打开即玩：<https://qq2174904377.github.io/wugang-hotel-net/>
- 浏览器自检页：<https://qq2174904377.github.io/wugang-hotel-net/selftest.html>（v3.5.0 基线 PASS 174 / FAIL 0）
- 版本：3.5.0 ｜ 产物 `index.html` 231,767 字节 ｜ 纯前端单文件（内联 CSS/JS，纯 ES5），无构建依赖
- 策划书：V3.0（手机版，已落地）/ V4.1（三维重构修订版，未落地，差距逐条登记）

## 一分钟上手

```bash
node tools/serve.mjs          # 局域网静态服务，打印本机与同网段地址
node tools/run-all.mjs        # 四个子程序并行跑一遍 + 写证据 + 写报告
node tools/progress.mjs       # 反磨洋工账本：没证据 / 空跑 / 红着 / 过期 一律 STALL
```

## 两种玩法

| 模式 | 怎么玩 | 网络 |
| --- | --- | --- |
| 单机 | 打开即玩，其余席位 AI 补位 | **零请求**：页面内没有 fetch、没有外链脚本/字体 |
| 房间联机 | 标题页「局域网联机」→「开房间」→ 6 位房间号 → 朋友输号进房 → 房主开局 | 找房走公网信令 `ntfy.sh`（只转发几百字节 SDP）；进房后对局数据 **WebRTC DataChannel 直连**（`iceServers: []`，不经过 STUN/TURN，不经过服务器） |
| 断网兜底 | 入口里「手工握手码」：邀请码 → 回应码 → 回传即连通 | 不依赖任何外部服务，代价是手工来回两次 |

两台设备通常要在同一 WiFi / 热点（同网段）才能直连成功；跨网段需要 STUN/TURN，本作按设计不带。
部署与排查详见 [docs/LAN-DEPLOY.md](docs/LAN-DEPLOY.md)。

## 子程序（并行推进 + 自检）

`tools/` 下每个 `.mjs` 都是一个独立子程序，`run-all.mjs` 并行拉起它们：

| # | 子程序 | 干什么 | 判什么 |
| --- | --- | --- | --- |
| 1 | `release.mjs` | 给 `version.json` 盖产物摘要（index/selftest 的 sha256）+ 生成 `MANIFEST.sha256` | 产物有没有被手改过 |
| 2 | `verify.mjs` | 静态自检 41 条：版本四处一致、20 区 / 120 节点 / 24 线索 / 8 角色 / 5 结局 / 4 档、单文件约束、单机零请求、信令常量在、v3.4/v3.5 回归口径、纯 ES5、自检页断言数 = 174 | 出货有没有退化 |
| 3 | `signal.mjs` | 用 Node 原样走一遍联机找房：POST 一条 `{t:"hi"}` 到 `ntfy.sh/wghotel2<房间号>` 再读回来 | 公网信令这条路通不通、topic 是否按房间隔离 |
| 4 | `spec-audit.mjs` | 拿 **V3.0 / V4.1 策划书**的硬指标逐条对出货代码（读的是 `index.html` 里的真表，不是文档抄数） | 策划书要的 vs 实际有的；未登记缺口直接非零退出 |
| 5 | `mutation.mjs` | 往仓库副本注入 6 个已知缺陷（吸顶根因、版本漂移、AP 漂移、AI 上墙额度回退、删信令、掏空自检），断言 `verify` 必须被**目标断言**抓到 | 自检本身是不是摆设 |
| 6 | `progress.mjs` | 反磨洋工账本：只看证据，不看谁说自己做完了 | 没证据 / 空跑 / 红着 / 证据早于产物 / 超时未复跑 / 原地打转 |
| 7 | `run-all.mjs` | 并行编排：跑完 → 落 `docs/evidence/*.json` → 写 `docs/REPORT.md` → 交 progress 复核 | 一次出结论 |
| 8 | `serve.mjs` | 静态服务器，打印局域网地址 | 局域网内怎么快速把页面递出去 |

### 反磨洋工是怎么落地的

1. **证据先于结论**：`tools/tasks.json` 是账本，`docs/evidence/<id>.json` 是 `run-all` 跑出来的真实结果（含 PASS/FAIL 计数、退出码、行级明细、sha256 摘要）。
2. **六条判据**（`progress.mjs`）：无证据、空跑（checks=0）、红着（FAIL>0）、证据早于产物（改了没重跑）、超时未复跑、原地打转（产物变过但连续 3 次摘要一模一样）——任一命中即 `STALL`，非零退出。
3. **自检的自检**：`mutation.mjs` 证明 41 条静态断言不是装饰——注入缺陷必须被抓，而且必须是被针对它的那条断言抓到。
4. **缺口必须登记**：策划书对账发现没做的，要么在 `tools/known-gaps.json` 写明原因，要么让 CI 变红。
5. **CI 双保险**：`.github/workflows/verify.yml` 在每次 push 上并行跑 `run-all`；浏览器侧由 `selftest.html` 跑 174 条运行时断言（判定 12 条、机器人八条禁令、单文件约束等）。

## 策划书对账结论（详见 docs/REPORT.md）

- **V3.0 手机版硬指标 13/14 已落地**；缺的那一条是本次对账**新发现**：5.6「暗点系统」（凶手每轮 2 点暗点：擦除 / 伪造 / 雇佣）在 `index.html` 里没有实现，`UNIMPLEMENTED.md` 也没登记——已写进 `tools/known-gaps.json`。
- **V4.1 三维重构硬指标 0/9 已落地**（480 对象、12 AP、四套变体真相、载体轮换、三维化身、10 米语音、破绽系统、专用服务器权威同步）：V4.1 是「替代 V3.x 的开发依据稿」，本仓库部署的是 V3.0 手机单页版，差距逐条登记而非含糊带过。

## 部署

- **GitHub Pages**：Settings → Pages → Deploy from a branch → `main` / `(root)`；推送即上线，无需构建。
- **局域网**：`node tools/serve.mjs --port 8080`，同网段打开打印出来的 `http://<IP>:8080/`。
- **公网连接**：保留上游的 `ntfy.sh` 信令（`wghotel2<6位房间号>`，只转发握手几段 SDP）+ 手工握手码兜底；信令是否可用由 `signal.mjs` 每次自检实测。
- **自建信令**：把 `index.html` 里的 `var SIG = "https://ntfy.sh/";` 换成自己 ntfy 实例地址即可（改完记得重跑 `node tools/run-all.mjs`，`verify` 会检查外链仍只有这一条）。

## 目录

```
index.html            游戏本体（单文件，3.5.0，与上游字节一致）
selftest.html         浏览器自检页（174 条运行时断言）
404.html / version.json / MANIFEST.sha256
tools/                8 个子程序 + tasks.json 账本 + known-gaps.json 缺口登记
docs/REPORT.md        并行自检报告（自动生成）
docs/evidence/        每个子程序的证据 JSON + history.jsonl
docs/LAN-DEPLOY.md    局域网 / 公网联机部署与排查
DECISIONS.md          上游实现取舍（含联机层 G1–G9）
UNIMPLEMENTED.md      上游未实现项与差异
```

## 免责

本作是虚构推理游戏，人物、地点、事件均为虚构；对局含拘禁、集体沉默等题材，开局前请提示内容强度（策划书 9.7 内容分级）。

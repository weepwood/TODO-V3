# TODO V3 Web 工程与验收基线 · 7814a24

**九批计划批次 1 已完成，正式发布仍为 NO-GO。** 浏览器套件合并复跑结果后为 159/160。唯一未通过的用例是 WebKit 长下拉列表滚动后的焦点检查。两项严格 UI parity 门禁仍未通过。

- Muse 实测日期为 2026-12-29。验证提交为 `7814a24aef8d291210ca5d96d59f044e3cad45ed`（`1.2.0-alpha.5`）。核对时 `codex/todo-v3-nine-batches` 与 `main` 同指该提交，工作区初始干净。
- 本批仅记录独立 V3 的隔离合成数据 Web 验收。未改产品代码、界面或测试断言，未操作 V2。
- core、构建过程、浏览器执行及故障复跑均采用 Muse 的记录。本次落档复核了静态检查、测试清单和已有 `dist/` 的包体，未重跑全量套件或重新构建。按唯一用例汇总，复跑只更新相应用例的结果。

## 实测环境

| 项目 | 配置与复跑条件 |
| --- | --- |
| 系统与依赖 | Linux Ubuntu 24.04，`npm ci` 成功。使用 `~/workspace/tools/node22` 下的 Node v22.14.0，与 CI 的 Node 22 一致。未使用系统默认 v24.22.1。 |
| 浏览器 | Playwright 1.65.1，Chromium 159.0.8154.6（rev 1255）、WebKit 27.2（rev 2388）。本机无 Edge，历史 E2E 列清单时指定 `TODO_BROWSER_CHANNEL=chromium`。 |
| 浏览器缓存 | `playwright install` 下载失败后，Muse 用 `curl` 从 `cdn.playwright.dev` 手动下载对应修订版的 ZIP，解压到 `~/.cache/ms-playwright`。 |
| WebKit | 依赖 GStreamer、EGL、GLES 等系统库。部分通过 apt 安装，部分从 deb 解包补入 WebKit 的 `sys/lib`。启动前设置 Mesa 的 `50_mesa.json` 路径、无显示器 EGL 平台和软件渲染，命令见下文。 |
| 服务重启 | 此环境服务重启后，apt 安装的库会丢失。等系统回放或补齐缺失的库后再跑 WebKit。浏览器缓存和补入缓存的 deb 库会保留。 |
| 语言环境 | 首轮为 `POSIX`。后续浏览器测试统一设置 `LANG=C.UTF-8` 和 `LC_ALL=C.UTF-8`，避免 Chromium 在下载中文文件名时返回 `download`。 |
| 临时目录 | `/tmp` 为 512 MiB tmpfs。所有测试都应先将 `TMPDIR` 指向工作区大磁盘上的可写目录，确认剩余空间。 |

## 静态检查与发布门禁

下表列出 Muse 的实测退出码。本次直接运行对应的 TypeScript、契约、CSS 和 parity 检查脚本，退出码一致。

| 检查 | 退出码 | 结果 |
| --- | ---: | --- |
| `npm run typecheck` | 0 | TypeScript 通过 |
| `npm run check:contracts` | 0 | 领域导入边界通过 |
| `npm run check:ui-css` | 0 | 三项重复组计数均未超过[仓库阈值](ui-css-audit-baseline.json) |
| `node scripts/audit-ui-css.mjs --details` | 0 | 53 个文件，526562 B，4569 条规则，13377 条声明 |
| `node scripts/check-v3-ui-parity.mjs` | 0 | 0/15 complete，15 partial，0 blocked |
| 同一 parity 脚本加 `--release` | 1 | 模块迁移未完成，既有发布阻塞 |
| 同一 parity 脚本加 `--original-ui` | 1 | 原版页面根复用未达标，既有等价性阻塞 |

CSS 审计的 `exactRepeatedGroups` 为 **0**，`sameValueGroups` 为 **1**，`conflictingValueGroups` 为 **53**。这些是静态分组计数，不能直接作为缺陷数。普通 parity 通过只说明[迁移登记](v3-ui-parity.json)符合脚本检查。复核时 11 个页面根中有 6 个标为 `REUSED`，5 个标为 `SHARED_LAYOUT_ONLY`。

## Core 串行验收

执行入口为 `sh tests/v3/check-web-freeze.sh core serial`。其中 typecheck、contracts、普通 parity 和 build 均退出 0。下表的耗时采用原始记录，未提供的分组耗时不作估算。

| 分组 | 通过数 / 总数 | 耗时 | 退出码与说明 |
| --- | ---: | ---: | --- |
| unit | 838/838 | 452.6 s | 0，`npm test` 含 `pretest` 的 typecheck |
| local | 326/326 | 129.8 s | 0 |
| series-epoch3 | 6/6 | 未记录 | 0 |
| scale | 9/9 | 未记录 | 首轮退出 1，修正环境后分两轮通过 |
| date | 2/2 | 未记录 | 0 |
| r7-local | 52/52 | 161.5 s | 0 |

**Scale 首轮有 8/9 项失败。** SQLite 写满 `/tmp` 后自动回滚，后续回滚报 `cannot rollback`。将 `TMPDIR` 移至工作区大磁盘后复跑，中途服务重启，先完成 7 项，再单独完成 P3、P4。合计 9/9 通过，保留首轮失败记录。

## 构建与包体

`npm run build` 退出 0。Vite 6.4.6 处理 3526 个模块，耗时 48.64 s。现存构建产物的原始大小与实测一致。

| 范围 | 大小 |
| --- | ---: |
| `dist/` 全部文件 | 4459505 B |
| JS 共 71 个文件 | 3853955 B |
| CSS 合计 | 586534 B |
| 最大 JS 分块 `PlanningWorkspace` | 413581 B（Vite 报告 gzip 123.49 kB） |
| 第二大 `TaskWorkspace` | 293610 B |
| 第三大 `v3-storage` | 255765 B |

**JS gzip 合计存在一处差异。** Muse 原始记录为 **1217035 B**，未注明压缩工具和参数。本次用 Node v22.14.0 的 `node:zlib` 默认参数逐文件压缩现有 `dist/` 下全部 71 个 JS（含 `sw.js`），合计 **1224170 B**。后续同口径比较采用复核值 1224170 B，计算命令见下文。原测差异原因未确认。

## 浏览器套件与复跑归因

Chromium 和 WebKit 串行验收。[`r7-browser`](../tests/v3/check-web-freeze.sh) 有 5 个文件，另从[浏览器清单](../tests/v3/web-freeze-browser.txt)的 63 个文件中排除 `pages-recovery.test.mjs`，纳入 62 个。两组共 67 个不同文件。按 Node 测试项计数，同一项内运行的两个引擎不重复计数。

| 阶段 | 文件数 | 测试项 | 通过 | 失败 | 跳过 | 取消 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 首轮 | 67 | 160 | 154 | 6 | 0 | 0 |
| 合并隔离复跑结果 | 67 | 160 | 159 | 1 | 0 | 0 |

首轮 61 个文件全过，以下 6 个文件各失败 1 项。复跑后，3 项归为时序不稳定，2 项在修正 locale 后通过，1 项仍在 WebKit 失败。文件名均省略 `tests/v3/` 前缀和 `.test.mjs` 后缀。

| 文件 | 首轮现象 | 隔离复跑与归因 |
| --- | --- | --- |
| `detail-interaction-ui` | `locator.waitFor` 等待包含 `injected view read failure` 的 `alert` 可见，10000 ms 超时 | 通过，按慢机时序不稳定（flaky）登记 |
| `plan-baseline-ui` | 下载名期望匹配 `/^TODO-计划基线-.*\.json$/`，实际为 `download` | UTF-8 locale 下通过 |
| `project-archive-ui` | 下载名期望为 `TODO-项目复盘-<uuid>.json`，实际为 `download` | UTF-8 locale 下通过 |
| `project-goals-ui` | `locator.waitFor` 在 12000 ms 超时 | 通过，按慢机时序不稳定（flaky）登记 |
| `running-recovery-ui` | 第 3 项长下拉列表滚动，`page.waitForFunction` 在 15000 ms 超时 | Chromium 通过，WebKit 复现 3 次，保留为已知失败 |
| `calendar-touch-r6` | 约 6 s 时 `locator.scrollIntoViewIfNeeded` 报 `Element is not attached to the DOM` | 通过，按慢机时序不稳定（flaky）登记 |

**两项下载失败已定位到 locale。** Muse 的探针显示，在 `POSIX` 下，Chromium 159 的 `suggestedFilename()` 对 ASCII 文件名正常，对中文文件名返回 `download`，WebKit 正常。改用 UTF-8 后两文件均通过，原下载名断言保留。

**批次 2 待复核 WebKit 焦点行为。** [长下拉列表用例](../tests/v3/running-recovery-ui.test.mjs#L198)将 `scrollTop` 设为 `scrollHeight` 后，等待 `document.activeElement` 的 `role` 变为 `listbox`，WebKit 在此处超时。需在「设计规范与视觉基线」中复核滚动和焦点变化，区分环境影响与产品缺陷。该项仍计失败。

## 清单、排除项与剩余门禁

- 历史工作台 E2E 仅执行 `--list`。实测和复核均为 **162 个文件、539 项**，未执行用例，不计入浏览器通过数。
- 排除历史恢复入口 `pages-recovery`、PostgreSQL 的 `pg-integration`、原生/Tauri、真实云及真实数据。未执行原生打包、正式部署或发布。
- 继续保留 WebKit 已知失败和两项严格 parity 阻塞。其他既有[发布门禁](r7-release-readiness.md)仍有效，批次 1 未改变发布结论。

## 后续批次复跑

在仓库根目录用 Bash 执行，按需要选择分组。下列命令供后续复跑，使用隔离合成数据，不连接正式服务。

### 环境前置清单

- 确认提交、Node 版本和磁盘空间，使用已按锁文件安装的依赖。示例临时目录位于工作区大磁盘，路径可按机器调整。
- 确认缓存中有对应修订版的浏览器，WebKit 系统库及 Mesa 文件可用。若 `50_mesa.json` 位于其他位置，按实际路径修改。
- 每轮使用新的绝对路径日志目录，保留首轮日志和退出码。重启服务或换终端后重新设置环境，检查系统库。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH"
export TMPDIR="$PWD/.todo-v3-tmp.local"
mkdir -p "$TMPDIR"
export LANG=C.UTF-8 LC_ALL=C.UTF-8
export __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json
export EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1
TODO_WEB_FREEZE_LOG_DIR=$(mktemp -d "$TMPDIR/web-freeze.XXXXXXXX")
export TODO_WEB_FREEZE_LOG_DIR

git log -1 --oneline
git status --short --branch
node -v
df -h "$TMPDIR"
locale charmap
test -r "$__EGL_VENDOR_LIBRARY_FILENAMES"
```

### 静态检查与历史 E2E 清单

```bash
npm run typecheck
npm run check:contracts
npm run check:ui-css
node scripts/audit-ui-css.mjs --details
node scripts/check-v3-ui-parity.mjs
TODO_BROWSER_CHANNEL=chromium npm run test:e2e -- --list
```

以下两条严格检查分别执行并记录退出码。在本基线上各自退出 1。

```bash
node scripts/check-v3-ui-parity.mjs --release
node scripts/check-v3-ui-parity.mjs --original-ui
```

### Core、规模复验与包体

```bash
sh tests/v3/check-web-freeze.sh core serial
```

core 已含 scale 和 build。仅需单独复验规模时执行下列命令。

```bash
node --import=tsx --test tests/v3/scale.test.mjs
```

构建后按原始字节数统计包体，并对每个 JS 单独 gzip 再求和。

```bash
node --input-type=module <<'NODE'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const files = readdirSync('dist', { recursive: true })
  .map(name => 'dist/' + name).filter(file => statSync(file).isFile())
const size = file => statSync(file).size
const bytes = group => group.reduce((total, file) => total + size(file), 0)
const js = files.filter(file => file.endsWith('.js'))
const gzip = js.reduce((total, file) => total + gzipSync(readFileSync(file)).length, 0)
console.log({ dist: bytes(files), jsFiles: js.length, js: bytes(js), gzip,
  css: bytes(files.filter(file => file.endsWith('.css'))) })
for (const file of js.sort((a, b) => size(b) - size(a)).slice(0, 3))
  console.log(file, size(file))
NODE
```

### 浏览器套件与已知失败

直接运行完整的 `check-web-freeze.sh serial` 会包含 `pages-recovery`。要复现批次 1 的范围，先串行跑 R7，再按清单逐文件跑其余 62 个。R7 的日志和退出码由脚本写入日志目录。

```bash
(
  set -o pipefail
  rc=0
  sh tests/v3/check-web-freeze.sh r7-browser serial || rc=1
  grep -Fvx 'tests/v3/pages-recovery.test.mjs' tests/v3/web-freeze-browser.txt |
    xargs -n 1 -P 1 -t node --test 2>&1 |
    tee "$TODO_WEB_FREEZE_LOG_DIR/browser.log" || rc=1
  exit "$rc"
)
```

如需复验首轮失败的 6 个文件，可在上述 UTF-8 环境中串行执行。

```bash
node --test --test-concurrency=1 \
  tests/v3/{detail-interaction-ui,plan-baseline-ui,project-archive-ui,project-goals-ui,running-recovery-ui,calendar-touch-r6}.test.mjs
```

批次 2 可先隔离复跑长下拉列表用例，保留 Chromium 和 WebKit 两个引擎。

```bash
node --test --test-name-pattern='长下拉列表滚动' tests/v3/running-recovery-ui.test.mjs
```

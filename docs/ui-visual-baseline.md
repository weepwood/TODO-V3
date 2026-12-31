# TODO V3 Web 视觉基线

**批次 2 已完成浏览器验收（2026-12-29，Muse 实测）。** 20 个场景、80 个唯一截图路径连续两轮完整生成并通过全部断言，两轮 manifest 结构与场景身份一致，文件大小仅 1 张相差 7 B，其余 79 张字节数相同。截图与 manifest 留在运行目录（`.todo-v3-tmp.local/visual-baseline-run4`、`run5`，各 80 张 PNG、约 6.8 MB），不纳入版本库；按下方复跑命令可重新生成。

本页配合 [设计规范](../DESIGN.md)、[CSS 所有权](ui-css-ownership.md) 与[批次 1 实测环境](v3-web-baseline-7814a24.md)使用。保留 [R6 历史审查](ui-audit-r6.md) 和既有证据目录。视觉检查不更新 [parity 登记](v3-ui-parity.json)，原有 0/15 complete 和严格门禁 NO-GO 仍有效。

## U8 收官复跑差异登记（待管理者沙箱外验收）

以 `5d173ff`（U7）为对照。保留 20 个合成场景 × 两主题 × Chromium、WebKit，每轮 80 张。使用下方命令另存两轮并逐张核对。沙箱没有启动浏览器，以下是按样式和入口推断的检查范围。

| 入口 | 每轮张数 | 预期差异与核对 |
| --- | ---: | --- |
| desktop | 32 | 设置长说明、样片、深色开关滑块、悬停与遮罩。比对任务行、详情、日历、规划、习惯的几何和层级。 |
| narrow | 16 | 深色覆盖、横向设置导航、抽屉与底部面板。核对触控目标、滚动和回焦。 |
| mobile | 32 | 通知可见时的勾选衬底与滚动避让、深色背幕、暖色渐变。检查 320px、390px、横屏及安全区。 |

另用 [U8 复跑清单](ui-u8.md) 覆盖空数据与交互。无可用清单、空分组、折叠但有任务、搜索无结果与未读完、单列和整个看板为空、完成及撤销均单独核对，不增加或替换矩阵路径。复跑 `mobile-search-ui` 与 `mobile-workspace-ui`，重点看减少动态效果、主操作触控、清除全部条件和对应清单录入。检查显式深色和系统暗色、不同强调色与材质的合成对比度。
## U7 复跑差异登记（待管理者沙箱外验收）

以 `afdc2ca` 的 U6 为对照。仍为 20 个合成场景 × 两主题 × 两引擎，每轮 80 张。下面是按选择器推断的差异范围，本批沙箱没有生成截图。原聚焦、高亮、中心命中、可见交集、宽度与触控断言均保留。

| 场景 | 张数 | 比对重点 |
| --- | ---: | --- |
| desktop / settings-overlay | 4 | 分组卡、分类选中、外观样片、遮罩及下拉层级。新增计算样式断言检查卡面与边线、菜单 16px 圆角与 5px 内距、选项 10px 圆角与 2px 键盘轮廓。 |
| narrow / settings | 4 | 全屏直角外壳、横向导航、卡片、上下排列字段与关闭入口，正文无横向溢出。 |
| desktop 其余 7 场景 | 28 | 侧栏设置入口描边、状态栏辅助字号及可见通知可变。对照任务行、详情、录入、日历、规划及习惯主体。 |
| narrow 其余 3 场景 | 12 | 核对可见状态栏、浮层与抽屉，任务、详情和日历布局无计划内调整。 |
| mobile 全部 8 场景 | 32 | 设置仅用于切换主题，常驻页面无计划内重排。检查 add 等底部面板实际露出的遮罩，区分全屏覆盖、系统安全区与可见通知。 |

[U7 清单](ui-u7.md) 另列八个分类、危险菜单与确认、命令搜索、手机独立设置与完成撤销。专项断言不能抵扣矩阵。保留批次 10 的 SmartSelect 回焦、指针锁及长下拉检查。每张差异均须按引擎、主题、场景单独定性。

## U6 复跑差异登记（管理者沙箱外已验收）

对照 `f87af3a` 的 U5，保留 20 个场景、两引擎、两主题和固定日期，仍以原焦点、可见交集、命中、溢出和 44px 触控门槛验收。下列 32 张手机截图为预期变化；管理者沙箱外一轮 80 张完整生成并通过，与 U5 逐张哈希比对 mobile 32 张变化、desktop/narrow 42 张一致，另 6 张 Chromium 为时刻线等时段相关非确定性差异。

| 场景 | 张数 | 预期与核对重点 |
| --- | ---: | --- |
| mobile / today | 4 | 朱橙渐变概览显示待办 6、预计 230 分钟、逾期 1，逾期与强调色分离。分组卡片、圆勾、清单副行、1/3 检查项、徽标、带标签底栏与居中添加按钮。 |
| mobile / add | 4 | 两张录入卡与识别预览，检查任务名称初焦和确认添加的键盘轮廓。 |
| mobile / search-filter | 4 | 搜索与筛选令牌、命中组卡片和副行，仍唯一命中索引任务。 |
| mobile / detail-checklist、save-conflict | 8 | 固定状态、属性与检查项等卡片。核对 1 / 3、子任务初始收起、冲突提示、保留备注与读取新版入口。 |
| mobile / reminder-edit、calendar、focus | 12 | 提醒控件、日历日期与当日日程、专注计时与任务绑定的令牌变化。保留原日期、编辑值与 15:00 计时。 |
| desktop 全部 8 场景、narrow 全部 4 场景 | 48 | 无计划内差异，分别核对 32 张桌面与 16 张兼容窄屏截图。 |

另按 [U6 复跑清单](ui-u6.md) 覆盖 320px、横屏、清单、习惯、子任务展开、同一请求重试、同步与撤销。专项不抵扣 80 张矩阵。

## U5 复跑差异登记（历史）

对照 `f10ccda` 的 U4，保留 20 个场景、两引擎、两主题、固定日期和原有焦点、命中、溢出门槛。本批没有采集截图。

| 矩阵场景 | 张数 | 预期与专项检查 |
| --- | ---: | --- |
| desktop / daily-plan | 4 | 单日标题，待办 6 项、预计 230 分钟、逾期 1 项的单条概览，时间轴与待安排卡片。等待真实任务行，检查标题与圆勾独立，移除旧三卡和版面说明。 |
| 其余 desktop、narrow 和独立手机 | 76 | 无计划内视觉变化。逐张核对今天概览、日历事件和详情，单列时刻线及其他非确定性差异。 |

看板和四象限不在原 20 个场景内。按 [U5 清单](ui-u5.md) 单独检查双主题、单列切换、空列、拖放、键盘完成及撤销、详情打开与关闭。不得以专项截图代替矩阵中的任何场景。

## U4 复跑差异登记（待管理者沙箱外验收）

对照 `0cb7184` 的 U3，沿用 20 场景 × 两引擎 × 两主题。U4 未采集截图。下表是预期差异，管理者复跑后需逐张归类。

| 场景 | 张数 | 预期与检查 |
| --- | ---: | --- |
| desktop / calendar | 4 | 低频操作收进「日历选项」，当日日程按钮与其同排。网格上移，今日描边、选中日标记、事件左条、浅底和更多链接变化。工作项目的任务色应与侧栏彩点一致。 |
| narrow / calendar | 4 | 同一月历控件按空间换行，检查 44px 操作高度、事件截断、更多入口与页面溢出。 |
| desktop 与 narrow 其余场景 | 40 | 无计划内变化。重点排除日历样式影响今天列表、详情和每日规划。 |
| mobile / 全部 8 场景 | 32 | 独立手机日历及其他场景均无计划内变化。 |

矩阵保留原日期、标题、新建事件、命中、焦点与溢出门槛。新增关闭态选项语义、今日描边和可见任务条的实际色值、透明度与文字对比度 ≥4.5∶1。为避免依赖当日密集事件的折叠顺序，用次日「整理统计模块测试结果」核对事件色。周历、打开选项、年历、当日日程和拖放另按 [U4 专项](ui-u4.md) 验收，不抵扣 80 张矩阵。

## U3 复跑差异登记（历史）

以 `cc87d7c` 的 U2 为对照。20 场景、双引擎、双主题共 80 张。下表为当时的预期差异。管理者已完成 U3 矩阵，U2 在入口去重后只有 Chromium 重新生成了 40 张，详见 [开发状态](ACTIVE.md)。

| 场景 | 张数 | 预期与检查 |
| --- | ---: | --- |
| desktop / list-selected | 4 | 保留 U2 的原行、副行与选中条。详情显示固定本机状态和工作区待同步数、标题圆勾、六行属性、分组卡片和「1/3 检查项」。 |
| desktop / detail-long-notes | 4 | 检查 12 行合成备注的保存、回顶、工具栏、编辑区边界和下方卡片位置。关闭按钮保持可见、可命中。 |
| narrow / detail | 4 | 兼容抽屉内采用同一组卡片。核对标题、标签、提醒、44px 操作区和原底栏，不允许正文或卡片横向溢出。 |
| 其余桌面与兼容窄屏 | 36 | 未打开详情的场景无计划内变化，包括日历、每日规划、习惯与设置浮层。 |
| mobile / 全部 8 场景 | 32 | 独立手机不挂载 U3 卡片。检查清单、保存冲突、专注及其他页面无计划内变化。 |

矩阵在三个详情场景增加卡面计算颜色、边框、圆角、无投影、局部溢出、进度真值和文字对比度 ≥4.5∶1 断言。继续保留原有焦点、命中、正文溢出和截图尺寸门槛。[详情目标专项](../tests/v3/inspector-targets-ui.test.mjs) 另核对六种强调色和三档字号密度的组合抽样。按 [U3 复跑清单](ui-u3.md) 复核未入镜的卡片、子页、异常状态和原版排序。

## U2 复跑差异登记（历史）

对照 `c3665a1` 的 U1 矩阵，逐张检查 20 场景 × 两引擎 × 两主题。以下为当时的预期变化，管理者已复跑，结果见 [开发状态](ACTIVE.md)。保留既有尺寸、溢出、焦点、命中和内容断言。

| 场景 | 本批预期与复核重点 |
| --- | --- |
| desktop / today | 新增概览断言，合成数据为待办 6、预计时长 230 分钟、逾期 1。检查圆勾、归属彩点、副行、逾期和截止徽标、虚线录入框。 |
| desktop / list-selected、detail-long-notes | 任务区为分组卡片和选中竖条，选中行副行显示「1/3 检查项」。详情内部布局和备注保存保持原状。 |
| desktop / capture-preview、settings-overlay | 录入与解析预览同卡，背景列表会变化。保留表单轮廓与浮层高亮。 |
| narrow / list、detail、settings | 仅核对桌面兼容工作区可见的卡片、圆勾和文案，检查 44px 目标、无元数据时收紧、抽屉、底栏和详情。 |
| desktop / calendar、daily-plan、habits 及 narrow / calendar | 无计划内业务页面变化，逐项排查非确定性差异。 |
| mobile / 全部 8 场景 | 仅已完成圆勾可随强调色改变。独立手机不挂载本批卡片及桌面副行，布局、交互与安全区应保持原状。 |

[任务行专项](../tests/v3/task-row-geometry-ui.test.mjs) 另覆盖宽屏触控、计划逾期、时长字段、收起侧栏后的概览刷新、圈色和减少动态效果。配合 [U2 复跑清单](ui-u2.md) 验证键盘、拖动和长按。专项不抵扣 80 张矩阵。

## U1 复跑差异登记（历史）

沿用 20 场景、双引擎、双主题和独立上下文。以改前矩阵为对照，按下面的类别逐张核对。U1 已由管理者在沙箱外完成 80 张复核，见 [开发状态](ACTIVE.md)。

- 32 张桌面图预计出现单侧栏、主区起点、标题和工具栏变化。设置浮层需核对六色与键盘高亮。日历走侧栏「日历」，每日规划走「视图」，习惯在常用组。
- 16 张兼容窄屏图保留原抽屉与底栏，检查配色、字号令牌、控件圆角与触控目标。32 张独立手机图只接受令牌变化，核对主区、强调色和优先级描边。
- 所有截图继续检查正文溢出、焦点、内容与命中尺寸，并新增挂载根五项颜色断言。意外的内容缺失、剪裁、操作路径或命中变化需逐项排查。复跑清单见 [U1 验收记录](ui-u1.md)。

## 矩阵与操作路径

[矩阵测试](../tests/v3/visual-baseline-matrix-ui.test.mjs)通过 [localWorkspace](../tests/v3/fixtures/local-workspace.mjs) 打包 [ui-demo](../tests/v3/fixtures/ui-demo.tsx)。每个场景、主题和引擎组合使用新的浏览器上下文与合成 IndexedDB。仅监听 `127.0.0.1` 随机端口，CSP 禁止外连。每个场景都在设置中选择浅色或深色。两个 390px 入口分别指定 `?ui=desktop` 和 `?ui=mobile`，并检查实际挂载的工作区。

| 界面 | 视口 | 入口 | 场景数 × 主题 × 引擎 | 计划图片 |
| --- | --- | --- | --- | ---: |
| desktop | 1440 × 1000 | desktop | 8 × 2 × 2 | 32 |
| narrow | 390 × 844 | desktop | 4 × 2 × 2 | 16 |
| mobile | 390 × 844 | mobile，开启触控与移动设备模拟 | 8 × 2 × 2 | 32 |

| 界面 | 场景标识 | 到达方式与关键内容 |
| --- | --- | --- |
| desktop | today | 侧栏进入今天，显示“整理今天的任务” |
| desktop | list-selected | 打开工作项目，点“检查 V3 索引性能”，核对选中行和详情标题 |
| desktop | detail-long-notes | 在该任务填写 12 行合成备注，等到已保存到本机，核对全文并回到开头 |
| desktop | capture-preview | 在新任务输入框录入明天下午 3 点、优先级和积分，核对解析后的标题、日期时间和优先级 |
| desktop、narrow | calendar | 桌面点击日历，窄屏从规划视图打开月历，等当日日期单元格出现 |
| desktop | daily-plan | 从视图打开每日规划，等当日列表和智能时间安排按钮出现 |
| desktop | habits | 导航进入习惯，显示“每日阅读”和新建习惯入口 |
| desktop | settings-overlay | 打开设置，通过键盘展开控件密度浮层，检查高亮选项可见与焦点 |
| narrow | list | 打开导航进入工作项目，显示目标任务行 |
| narrow | detail | 点该行进入窄屏详情，核对任务标题和关闭入口 |
| narrow | settings | 打开设置，核对工作台外观与关闭入口 |
| mobile | today | 等概览 6 项待办、230 分钟、逾期 1，核对任务标题和 1/3 检查项，抽查添加任务 |
| mobile | add | 点添加任务，检查初始焦点、识别预览和确认添加 |
| mobile | search-filter | 搜索“索引”，选高优先级，核对唯一命中和筛选按钮 |
| mobile | detail-checklist | 进入任务详情，核对 1 / 3 进度和“验证索引一致性”复选框 |
| mobile | reminder-edit | 从管理提醒新增并保存固定提醒，再进入编辑页改时间，抽查保存 |
| mobile | calendar | 打开今日日历，等日程加载并核对选中日期按钮 |
| mobile | focus | 从任务前往专注，选择 15 分钟，核对绑定、计时器和开始任务专注 |
| mobile | save-conflict | 编辑手机备注，经 fixture 应用服务另存新版本后点保存，核对冲突、草稿保留和读取新版按钮 |

没有设计替代场景。保存冲突沿用[手机工作区测试](../tests/v3/mobile-workspace-ui.test.mjs)的 `executeFromView` 并发写入路径。最终反馈由真实界面产生。

## 采集条件与断言

- 在页面加载前固定本地时间为 2026-12-16 10:00（Asia/Tokyo），保留真实定时器。使用 zh-CN、DPR 1、减少动态效果。首轮复跑应使用批次 1 的 Playwright 1.65.1、Chromium 159.0.8154.6 和 WebKit 27.2，实际引擎版本随图登记。字体环境变化应单独记录。
- 等待场景内容、可见忙碌状态结束、`document.fonts.ready` 和两个绘制帧。核对根节点的主题、Studio、经典材质、朱橙强调（U1 前为蓝色）、标准字号与密度。这些是空白合成工作区的初值。共享 `useAppearance` 的兼容默认值为 legacy，[V3 宿主](../src/platform/v3/AuthenticatedHost.tsx)与合成入口均显式传入 studio。
- 正文要求 `document.documentElement.scrollWidth <= innerWidth + 1`。设置分类导航等局部滚动容器保留自身滚动，不抵扣正文溢出。每张记录关键内容和抽查控件的尺寸及可见交集，含任务行场景的标题可见宽度。
- 通过 Tab 进入键盘输入状态，再聚焦指定控件。密度浮层检查当前高亮选项的焦点、`:focus-visible`、计算轮廓及中心命中。快速录入检查表单轮廓。手机每场景抽查表中主要控件的宽和高均至少 44 CSS px。该抽查不覆盖完整 Tab 顺序或全部辅助技术。
- [视觉一致性](../tests/v3/visual-consistency-ui.test.mjs)保留三种材质、双主题、字号、密度和主按钮文字对比度 ≥ 4.5:1 检查，另存到 `$TMPDIR/todo-v3-consistency-*`。[任务行几何](../tests/v3/task-row-geometry-ui.test.mjs)继续检查标题与完成控件。[手机工作区](../tests/v3/mobile-workspace-ui.test.mjs)另含 320px、横屏、键盘及保存保护场景。专项结果不计入 80 张。

## 复跑与比较

在仓库根目录使用 Bash。先按[环境前置清单](v3-web-baseline-7814a24.md#环境前置清单)核对浏览器缓存、系统库、字体和可写空间。运行环境须允许浏览器进程通信和本机回环监听。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH"
export TMPDIR="$PWD/.todo-v3-tmp.local"
mkdir -p "$TMPDIR"
export LANG=C.UTF-8 LC_ALL=C.UTF-8
export __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json
export EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1
node -v
df -h "$TMPDIR"
locale charmap
test -r "$__EGL_VENDOR_LIBRARY_FILENAMES"
fc-match 'sans-serif:lang=zh-cn'
export TODO_WEB_FREEZE_LOG_DIR="$(mktemp -d "$TMPDIR/visual-check.XXXXXXXX")"
echo "$TODO_WEB_FREEZE_LOG_DIR"

run_visual_check() {
  local name="$1" rc
  shift
  "$@" > "$TODO_WEB_FREEZE_LOG_DIR/$name.log" 2>&1
  rc=$?
  printf '%s\n' "$rc" > "$TODO_WEB_FREEZE_LOG_DIR/$name.exit"
  tail -n 12 "$TODO_WEB_FREEZE_LOG_DIR/$name.log"
  printf '%s exit=%d\n' "$name" "$rc"
  return "$rc"
}
(
  failed=0
  run_visual_check scroll node --test --test-name-pattern='长下拉列表滚动' tests/v3/running-recovery-ui.test.mjs || failed=1
  run_visual_check consistency node --test tests/v3/visual-consistency-ui.test.mjs || failed=1
  run_visual_check geometry node --test tests/v3/task-row-geometry-ui.test.mjs || failed=1
  run_visual_check mobile node --test tests/v3/mobile-workspace-ui.test.mjs || failed=1
  run_visual_check css npm run check:ui-css || failed=1
  for run in first second; do
    export TODO_VISUAL_BASELINE_DIR="$TODO_WEB_FREEZE_LOG_DIR/$run"
    run_visual_check "$run" node --test tests/v3/visual-baseline-matrix-ui.test.mjs || failed=1
  done
  exit "$failed"
)
```

未指定输出路径时，矩阵在 `$TMPDIR/todo-v3-visual-*` 下新建目录。指定时每轮使用单独目录。图片路径形如 `chromium/desktop-list-selected-light.png` 或 `webkit/mobile-save-conflict-dark.png`。每张输出 `V3_VISUAL_SHOT`、序号、路径和字节数。文件以独占方式写入，保留既有证据。独立场景失败时输出 `V3_VISUAL_SHOT_FAILED` 和原因，测试最终失败。只有完整通过后才写出 `manifest.json` 并输出 `V3_VISUAL_MATRIX_OK 80`。PNG 和运行清单均留在临时目录，不纳入版本库。

两轮均退出 0 后，用以下命令核对 manifest 结构、场景身份、实际文件尺寸和字节数。按相对路径比较，差值为第二轮减第一轮。不设像素容差，文件大小相同也不能证明逐像素相同。视觉差异需人工复核。

```bash
node --input-type=module <<'NODE'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
const shape = value => Array.isArray(value) ? value.map(shape)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).map(([k,v]) => [k,shape(v)]))
    : typeof value
function load(run) {
  const dir = join(process.env.TODO_WEB_FREEZE_LOG_DIR,run)
  const m = JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'))
  assert.equal(m.count,80)
  assert.equal(m.captures.length,80)
  assert.equal(new Set(m.captures.map(c => c.file)).size,80)
  for (const c of m.captures) {
    const png = readFileSync(join(dir,c.file))
    assert.equal(png.length,c.bytes)
    assert.equal(png.readUInt32BE(16),c.viewport.width)
    assert.equal(png.readUInt32BE(20),c.viewport.height)
  }
  return m
}
const a = load('first'), b = load('second')
assert.deepEqual(shape(a),shape(b))
const identity = ({surface,scene,engine,version,theme,viewport,file}) =>
  ({surface,scene,engine,version,theme,viewport,file})
assert.deepEqual(a.captures.map(identity),b.captures.map(identity))
const delta = b.captures.map((c,i) => c.bytes-a.captures[i].bytes)
console.log({count:delta.length,changed:delta.filter(Boolean).length,
  minBytes:Math.min(...delta),maxBytes:Math.max(...delta),maxAbsBytes:Math.max(...delta.map(Math.abs))})
NODE
```

## 已登记问题

1. **设置弹窗内下拉浮层键盘焦点缺陷（批次 10 已修复）。** 2026-12-30 管理者在沙箱外用 Node v22.14.0、Chromium 和 WebKit 复核。修复前，键盘或指针打开后选项均无焦点和高亮，方向键与 Enter 无效，Escape 连带关闭弹窗并残留 `body` 的 `pointer-events: none`。SmartSelect 将 Portal 内容注册到 Dialog 的 FocusScope，并由最内层下拉捕获 Escape。修复后两引擎均聚焦并高亮当前值，↑/↓ 移动高亮，Enter 选中后焦点回到触发器，Escape 只收起下拉，弹窗保持打开。初版[专项回归](../tests/v3/smart-select-modal-ui.test.mjs) **1/1**（双引擎同一用例），长下拉、视觉一致性和模板弹窗相关回归合计 **7/7**。收尾扩展的输入法、长按、程序关闭、弹窗外取消断言与新增嵌套弹窗卸载用例已随专项 2/2 双引擎复验通过，矩阵终版复跑 80/80。本批未整套复跑浏览器套件。
2. **WebKit 长下拉滚轮已复核解决（测试侧）。** 批次 1 已知失败实际卡在用例第 238 行的滚轮回顶等待，而非列表焦点：探针显示滚动到底后焦点正常转到 listbox（双引擎），Home/End/Enter 均正常；差别在单次 `mouse.wheel(0,-300)` 在 Chromium 直接回顶，WebKit 只从 101 滚到 89（下一 tick 到 8 再到 0）。用例改为有界重复同一滚轮 tick（最多 10 次）直至回顶，`scrollTop===0` 断言保留不变，双引擎已通过。产品代码未改。
3. **正文、焦点和触控的数值豁免清单为空。** 批次 2 矩阵正文横向溢出最大值为 0 px，手机主要触控抽查全部 ≥44×44 px。2026-12-30 管理者在沙箱外复跑批次 10 双引擎矩阵 **1/1**，**80/80** 张生成并通过断言，`settings-overlay` 已抽查高亮选项的焦点。与批次 9 逐张比对，**73/80** 张哈希一致。差异 7 张中，4 张为 `settings-overlay` 在两引擎、两主题下的预期高亮和焦点环变化，另 3 张 Chromium 手机图各仅有 2–7 个像素的抗锯齿差异。后续若需登记，按引擎、界面、场景、主题、目标、实测值和原因逐项复核。

### 验证记录

2026-12-29 Muse 在沙箱外按批次 1 环境清单实测（Node v22.14.0、Chromium 159.0.8154.6、WebKit 27.2、UTF-8、大磁盘 TMPDIR）。Codex CLI 会话内因沙箱禁止回环监听未能跑浏览器，矩阵与探针由 Muse 复跑。

| 项目 | 退出码 | 本次结果 |
| --- | ---: | --- |
| 长下拉列表滚动（running-recovery-ui） | 0 | 1/1 双引擎通过（滚轮 tick 有界重复后） |
| visual-consistency-ui | 0 | 1/1 |
| task-row-geometry-ui | 0 | 2/2 |
| mobile-workspace-ui | 0 | 18/18 |
| check:ui-css | 0 | 53 个文件，完整重复 / 同值 / 冲突组为 0 / 1 / 53 |
| visual-baseline-matrix-ui 两轮 | 0、0 | 每轮 80/80 张（desktop 32、narrow 16、mobile 32），manifest 一致，大小差最大 7 B（1 张） |
| typecheck / check:contracts | 0、0 | 通过 |
| parity 普通 / `--release` | 0、1 | 0/15 complete、15 partial；严格门禁仍 NO-GO |

与 R6/R10 的历史 40 文件口径不同，本次 CSS 审计包含 28 个共享入口文件、13 个 V3 样式清单文件和 12 个独立手机样式文件。方案中的简写路径按仓库目录展开，未更改历史阈值。

浏览器清单 62 个文件（除 pages-recovery 与矩阵本身）逐个复跑：首轮 49 个文件通过、13 个失败，失败均为慢机超时或服务重启后 WebKit 系统库丢失（libgstreamer），隔离复跑 12 个通过；mobile-habit-ui 的 Chromium 部分通过（4 项），WebKit 部分因缺库未能复验。r7-browser 5/5。unit/local 等 core 分组本批未重跑（无产品代码改动，批次 1 基线 838/838、326/326、52/52 沿用）。

截图抽查（真实渲染，非空白/报错页）：Chromium desktop-today-light、desktop-settings-overlay-dark（浮层展开、触发器焦点环可见），WebKit mobile-save-conflict-dark（冲突提示与读取新版按钮）、narrow-detail-light。

### 长下拉焦点复核

该用例已按已登记问题 2 修复并通过。以下探针保留作回归定位工具：若 WebKit 再次超时，用同一环境执行。探针只在新建的合成页面内记录事件，保留原来的鼠标位置和自然滚动。手动聚焦仅发生在原等待失败并完成采样后，不计入测试结果。

```bash
node --input-type=module <<'NODE'
import {localWorkspace} from './tests/v3/fixtures/local-workspace.mjs'
await localWorkspace(async (p,engine) => {
  const by = (root,role,name) => root.getByRole(role,{name,exact:true})
  const side = p.locator('.sidebar'), group = by(side,'button','业务模块')
  if (await group.getAttribute('aria-expanded') === 'false') await group.click()
  await by(side,'button','专注').click()
  const queue = by(p,'region','今日专注队列')
  await queue.locator('summary').click()
  await queue.getByText(/显示 [1-9]\d*\/\d+ 项候选/).waitFor()
  await by(queue,'combobox','选择队列任务').click()
  const view = p.locator('.smart-select-viewport')
  await view.waitFor()
  await p.waitForFunction(() => document.activeElement?.getAttribute('role') === 'option')
  await view.evaluate(v => {
    const trace = window.selectTrace = []
    const role = n => n?.getAttribute?.('role') ?? n?.nodeName
    const note = window.noteSelect = (event,target) => {
      const a = document.activeElement, b = a.getBoundingClientRect(), r = v.getBoundingClientRect()
      trace.push({event,target:role(target),active:role(a),t:performance.now(),
        top:v.scrollTop,max:v.scrollHeight-v.clientHeight,option:[b.top,b.bottom],view:[r.top,r.bottom]})
    }
    for (const type of ['scroll','focusin','focusout','pointermove','pointerleave']) {
      document.addEventListener(type,e => note(type,e.target),true)
    }
    for (const [proto,name] of [[HTMLElement.prototype,'focus'],[Element.prototype,'scrollIntoView']]) {
      const original = proto[name]
      proto[name] = function(...args) {
        note(name+' called',this)
        const result = original.apply(this,args)
        note(name+' returned',this)
        return result
      }
    }
    note('before',v)
    v.scrollTop = v.scrollHeight
    note('after',v)
  })
  let failed = false
  try {
    await p.waitForFunction(() => document.activeElement?.getAttribute('role') === 'listbox')
  } catch (error) {
    failed = true
    console.log(engine,error.message)
  }
  console.log(engine,await view.evaluate(async (v,failed) => {
    const box = v.closest('[role=listbox]')
    const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await frames()
    window.noteSelect('settled',box)
    if (failed) {
      window.noteSelect('manual',box)
      box.focus({preventScroll:true})
      await frames()
      window.noteSelect('manual settled',box)
    }
    return window.selectTrace
  },failed))
})
NODE
```

对照两个引擎的滚动偏移、可视边界、活动角色、`focus` 返回时的焦点和后续事件。若焦点回到 option，结合 `pointermove`、`scrollIntoView` 顺序核对 Radix 行为。仅凭超时无法认定存在焦点抢回。修复后须再次通过原用例的滚动位置、Home / End、Enter、滚轮、Escape 与指针选择断言。

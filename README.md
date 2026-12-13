# 侧栏插件收纳 · Sidebar Plugin Fold

把 DSH 左侧栏里多余的插件面板图标自动收进内置的 **「更多」** 菜单，侧栏只留主入口；每次页面加载都会重新收起一次。

![侧栏插件面板图标被收进「更多」菜单](docs/preview.svg)

- 包名：`@local/dsh-sidebar-plugin-fold`
- 版本：`1.0.2`
- 适配：DSH `^0.3.0-rc.1`（`package.json` 的 `engines.dsh`，实测于 `0.3.0-rc.1`）

---

## 为什么需要它

DSH 的侧栏会为每个注册了面板的插件显示一个入口图标。插件装多了以后，图标会一路排下去，把「更多」挤到很下面，主入口反而不显眼。DSH 本身提供了「从侧栏取消固定」的能力，但那是**会话级**的：手动点掉一批图标，刷新后又全部回来了。

本插件做的是同一件事，只是每次加载都自动做一遍——用宿主自己的取消固定动作，不绕过它的状态管理，因此「更多」菜单里的行为与手动操作完全一致。

## 行为

1. **加载即收起**：侧栏渲染后，把面板列表中每一行的「从侧栏取消固定」按钮点一次，等价于你逐个手点。
2. **会话内固定优先**：收起只做一次。你在本次会话里把某个面板固定回侧栏，插件不会再来抢；刷新后宿主的固定状态重置，插件再次收起。
3. **后注册的插件也会被收**：加载后若有插件稍晚注册面板（例如排序靠后的插件），订阅与观察器会再跑一轮；面板列表安静一段时间后停止，避免与你的后续操作打架。
4. **兜底路径**：若侧栏处于收起状态导致 DOM 轮询没能生效，第一次打开「更多」时，插件会通过宿主提供的 `onPinnedChange` 把剩余面板取消固定。
5. **顺带一个动效**：宿主的共享菜单只给右键上下文菜单做动画，普通下拉是硬出现的。本插件只给自己所在的那个「更多」菜单加 160ms 的下落淡入，并遵守 `prefers-reduced-motion`。

## 安装

本包是本地插件（`private: true`），不作为 npm 包发布，按本地 bundle 使用。

**方式一：目录安装**

在 DSH 里用插件管理器的 bundle 安装，目标指向本目录：

```
plugin_manager install_bundle  target: D:/Zeph/Desktop/sidebar-plugin-fold
```

**方式二：手工接入 profile**

1. 在 profile 的 `package.json` 里加一条本地依赖：

   ```json
   "dependencies": {
     "@local/dsh-sidebar-plugin-fold": "link:D:/Zeph/Desktop/sidebar-plugin-fold"
   }
   ```

2. 把包名加入同一个文件的 `dsh.profile.bundles` 数组。
3. 重启 DSH（或重新加载窗口）。插件通过 `cordis.patch.yml` 把自己插入运行时，`index.js`（Host 半边）为空，行为全部在 `client.js` 里。

## 兼容性

`engines.dsh` 是 `^0.3.0-rc.1`。DSH 用这个字段判断插件能否加载，低于该版本会被直接拒绝并提示「不兼容」。

升级 DSH 后若插件被拒，处理顺序：

1. 先确认是**版本声明过期**还是**接口真的变了**——本插件依赖的 `sidebar.panellist.actions` 槽位、面板行的 `aria-label`、`data-menu-material` 属性、`slots.entriesOfSlot/subscribe/register` 都属于公开表面，历史上长期稳定。
2. 只是声明过期时，把 `engines.dsh` 改成以当前运行版本为下界的范围（预发布后缀要原样保留，例如 `^0.3.0-rc.1`），同时 bump `version`。
3. 重新安装或重载后验证一次真实的折叠行为，不要只看「加载成功」。

## 实现要点

| 关注点 | 做法 |
| --- | --- |
| 定位面板列表 | 按结构找，不依赖哈希类名：含 `button[aria-haspopup="menu"]` 且有直接 `<div>` 子节点的 `<nav>` |
| 定位某行的取消固定按钮 | 行内首个按钮的 `aria-label` 是面板名，取消固定按钮的标签包含该名字且不等于它；按标签选，不按位置选 |
| 触发折叠 | 直接 `click()` 宿主的原生按钮，复用它的状态写入逻辑 |
| 何时重试 | `MutationObserver` + 300ms 轮询 + `ctx.slots.subscribe('sidebar.panellist')`，直到面板列表静默或超时（上限 30s） |
| 菜单动效隔离 | 在自身节点上向上找 `[data-menu-material]` 打 `data-dsh-fold-menu` 标记，CSS 只命中这个菜单 |
| 兜底 | `sidebar.panellist.actions` 里注册一个不可见组件，首次挂载时对 `props.entries` 中仍 pinned 的项调 `onPinnedChange(id, false)` |

## 文件结构

```
sidebar-plugin-fold/
├── package.json        # 元数据、exports、engines.dsh、dsh.client 声明
├── cordis.patch.yml    # 把自己插入运行时
├── index.js            # Host 半边（空实现）
├── client.js           # 全部行为：DOM 折叠 + 槽位注册 + 菜单动效
├── locale/
│   ├── zh.json         # 中文标题与描述（插件详情页）
│   └── en.json         # 英文标题与描述
├── docs/
│   ├── DETAIL.md       # 插件详情页正文
│   └── preview.svg     # 示意图
└── icon.svg            # 插件图标
```

## 已知限制

- 依赖侧栏 DOM 结构与 `aria-label` 文案约定，属于「结构定位」而非「稳定 API 定位」；宿主若改动面板行结构或标签拼接方式，需要同步调整 `findPanelNav` / `unpinAllRows`。
- 收起发生在加载阶段，若你在页面刚打开的头几秒内就固定面板，可能与折叠过程撞车；插件在面板列表静默 6 秒后即停止，撞车窗口有限。
- 只在 web 客户端生效（`dsh.client.platform: "web"`）。

## 许可

未附带许可证文件，`package.json` 标记为 `private`，仅供本地/个人环境使用。

# <img src="img/cotton.png" width="32" height="32" valign="middle" alt="cotton"> 种植园尨译助手 (Zhongzhiyuan Moetran Helper)

**简体中文** | [English](README.en.md) | [日本語](README.ja.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4.svg?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/dmhiaoiooempjolchnmieedagkjcbbkk)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue.svg)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform: Chrome](https://img.shields.io/badge/Platform-Chrome%20%2F%20Edge-orange.svg)](https://www.google.com/chrome/)
[![Privacy Policy](https://img.shields.io/badge/Privacy-Policy-purple.svg)](docs/Privacy%20Policy.md)

**种植园尨译助手** 是一款专为 [Moetran (尨译)](https://moetran.com) 翻译平台成员（尤其是种植园汉化组成员）打造的高颜值、自动化浏览器扩展（Chrome Manifest V3）。

它能够自动感知登录状态、精准抓取翻译与校对进度，并集成了 **内置日语辞書（MOJi + Weblio）**、**日文常用符号快捷输入面板**、**防闪烁主题切换 (Anti-FOUC)**、**灵动岛悬浮挂件** 以及 **一键工作简报生成** 功能。

---

## ✦ 核心特性 (Features)

- ❖ **全维工作数据统计**
  - **全量项目统计**：自动迭代 API 多页数据，精确统计您历史参与的所有项目总数及种植园项目数。
  - **最近 20 项目精细监控**：句数统计（翻译 / 校对句数）、完成率及状态分布基于最近 20 个项目展示。
  - **当前项目实时感知**：在网页具体项目区，悬浮挂件自动读取当前项目的实时进度，并支持生成专属项目简报。
  - **双 100% 完成规则**：仅在翻译进度与校对进度**同时达到 100%** 时判定为已完成 (Finished)。

- ❖ **内置日语辞書、梗百科与符号工具**
  - **MOJi 辞書 (日中/中日)**：查词自动获取假名、发音、声调、详细中文释义及精选双语例句。
  - **Weblio 国語 (日日)**：原生解析 Weblio 词条内容，提供权威日日释义与直接跳转入口。
  - **梗百科 (萌娘百科 / Pixiv百科)**：内置 **萌娘百科 (Moegirl Wiki)** 与 **ピクシブ百科事典 (Pixiv Dic)** 双源梗百科，自动解析词条导言/摘要与首图，支持选中文本一键快捷查询。
  - **日文符号快捷面板 (`mt-action-jsym`)**：预置日文括号（`「」` `『』` `【】`）、标点（`・` `…` `〜`）与特殊标记，点击自动在当前输入框光标处插入符号并保持选区与焦点（兼容 React / Vue 数据绑定模型）。
  - **可拖拽独立窗口**：词典、梗百科与符号面板均可拖拽并自动记忆持久化位置 (`mt-jdict-pos` / `mt-mwiki-pos` / `mt-jsym-pos`)。

- ❖ **防闪烁主题与极简 UI**
  - **三档主题控制**：支持 **跟随系统 (System)**、**强制深色 (Dark)** 和 **强制浅色 (Light)**。
  - **Anti-FOUC 预加载**：在 `document_start` 阶段给 `<html>` 设置 `data-mt-theme` 属性，彻底消除刷屏闪烁。
  - **灵动岛悬浮挂件**：嵌入 `moetran.com` 网页，具备 Pointer Events 拖拽吸附、边缘裁剪防溢出与平滑二级选单。

- ❖ **高效汇报与网络优化**
  - **一键工作简报**：自动生成符合团队规范的 Markdown 简报（全量统计/当前项目统计）并写入剪贴板。
  - **头像防盗链修正**：基于 MV3 `declarativeNetRequest` 自动修饰 Header，解决 `m-t.pics` 图片 403 跨域问题。

- ❖ **飞书表格同步 (Feishu Bitable Sync)**
  - **快速更新进度**：一键将最近参与的 10 个漫画进度同步到飞书多维表格，自动识别「漫画名 → 最新话数 / 当前进行话数 / 状态 / 图源 / 参与人员」。
  - **全量初始导入**：支持一次性导入种植园汉化组全部项目，并自动创建缺失字段。
  - **单项目同步**：在网页内浏览具体项目时，可将该漫画的最新进度实时同步到飞书。
  - **话数选取引擎**：根据平台项目状态（进行中 / 已完结 / 计划删除）与话数（繁体数字字符全角常规化、带后缀变体、纯文字话名如番外篇等）自动识别「最新话 / 当前进行话」。
  - **性能优化**：成员信息并行拉取、飞书全量记录与 Token 短期缓存、Bitable `batch_update` / `batch_create` 批量写入，「更新进度」从分钟级降至 **10 秒内**。

---

## ✦ 界面展示 (Screenshots)

<details open>
<summary><b>▸ 扩展 Popup 弹窗与灵动岛悬浮胶囊</b></summary>
<br>

| Popup 扩展弹窗仪表盘 | 灵动岛悬浮胶囊挂件 |
| :---: | :---: |
| <img src="img/screenshots/popup.png" width="380" alt="Popup 弹窗界面"> | ![悬浮挂件界面](img/screenshots/widget.gif) |
| *全量统计、最近 20 个项目列表与分步诊断* | *灵动岛胶囊交互与平滑二级选单* |

</details>

<details open>
<summary><b>▸ 内置日语辞書 (MOJi + Weblio)</b></summary>
<br>

| 日语辞書窗口 (MOJi 日中 / Weblio 日日) |
| :---: |
| ![日语辞書界面](img/screenshots/dictionary.png) |
| *假名、发音、例句与权威日日释义* |

</details>

<details open>
<summary><b>▸ 内置梗百科 (萌娘百科 + Pixiv百科)</b></summary>
<br>

| 梗百科弹窗 (萌娘百科 / Pixiv百科) |
| :---: |
| ![梗百科界面](img/screenshots/mwiki.png) |
| *解析网络梗/ACG词条导言、图文摘要与外链，支持选中文本一键快捷查询* |

</details>

<details open>
<summary><b>▸ 日文常用符号快捷输入面板</b></summary>
<br>

| 符号面板快捷插入 (Japanese Symbols Panel) | 自定义快捷键 |
| :---: | :---: |
| ![日语符号快捷键入](img/screenshots/Symbol.gif) | ![自定义符号快捷键](img/screenshots/symbol_shortcut.gif) |
| *点击面板符号自动向当前输入框光标处插入，保持选区与焦点* | *点击 ⚙ 为 5 个快捷键更换符号或重新录制按键，保存后可直接用快捷键插入* |

</details>

<details open>
<summary><b>▸ 当前项目实时统计 Modal (未打开项目 / 已打开项目)</b></summary>
<br>

| 未打开项目时 (默认提示) | 已打开项目时 (句数/进度/简报) |
| :---: | :---: |
| <img src="img/screenshots/project_stats1.png" width="360" alt="未打开项目状态"> | <img src="img/screenshots/project_stats2.png" width="360" alt="已打开项目状态"> |
| *智能提示前往项目列表* | *实时计算句数、完成度与专属简报* |

</details>

<details open>
<summary><b>▸ 飞书表格同步进度</b></summary>
<br>

| 手动同步的进度与结果 |
| :---: |
| ![飞书同步进度](img/screenshots/feishu_sync.gif) |
| *点击「更新进度」后，按钮上显示当前步骤、数量和进度条；同步结束后保留结果，直到点击弹窗* |

</details>

<details open>
<summary><b>▸ 翻译页原图调暗 (深色模式)</b></summary>
<br>

| 调暗前 | 调暗后 |
| :---: | :---: |
| ![调暗前](img/screenshots/image_dim_before.png) | ![调暗后](img/screenshots/image_dim_after.png) |

*深色模式下，原图亮度降至 80%，周围的底色改为深色；标记和译文不受影响*

</details>

<details>
<summary><b>▸ 主题模式对比 (深色 / 浅色)</b></summary>
<br>

| 强制深色模式 (Dark) | 强制浅色模式 (Light) |
| :---: | :---: |
| ![深色模式](img/screenshots/theme_dark.png) | ![浅色模式](img/screenshots/theme_light.png) |

</details>

---

## ✦ 快速开始 (Quick Start)

**推荐**：直接从 [Chrome 应用商店](https://chromewebstore.google.com/detail/dmhiaoiooempjolchnmieedagkjcbbkk) 安装，然后从第 3 步开始使用。如需从源码安装，请按以下步骤操作：

1. **下载源码**：
   ```bash
   git clone https://github.com/CderF/Moeflow-extend.git
   ```
2. **加载扩展程序**：
   - 打开 Chrome / Edge 浏览器，访问 `chrome://extensions/`
   - 开启右上角的 **开发者模式 (Developer mode)**
   - 点击左上角 **加载已解压的扩展程序 (Load unpacked)**，选择 `Moeflow-extend` 文件夹
3. **开始使用**：
   - 在浏览器中打开并登录 [moetran.com](https://moetran.com)，点击扩展图标或网页右下角悬浮挂件即可！

---

## ✦ 目录结构

```text
Moeflow-extend/
├── manifest.json             # Chrome Extension Manifest V3 配置文件
├── background.js             # Service Worker 后台服务 (统计刷新、API 中转、辞書/梗百科代理与飞书同步调度)
├── content.js                # 网页 Content Script (悬浮胶囊挂件、词典弹窗、梗百科、符号面板、单项目统计)
├── content.css               # 悬浮挂件、词典/梗百科窗口、符号面板与 Modal 样式 (iOS Dynamic Island 风格)
├── popup.html                # 扩展 Popup 视图 HTML
├── popup.js                  # 扩展 Popup 逻辑 (数据渲染与诊断测试)
├── popup.css                 # 扩展 Popup 样式 (Apple SF 风格 Design Tokens)
├── theme-preloader.js        # 网页防闪烁主题预加载脚本 (document_start)
├── popup-theme-preloader.js  # Popup 防闪烁主题预加载脚本
├── moetran-theme.css         # Moetran 网页端定制主题样式表
├── rules.json                # declarativeNetRequest 头像 Referer 修改规则
├── docs/
│   ├── Privacy Policy.md     # 扩展隐私政策文档
│   ├── proposals/            # 提案与规格文档 (proposal-quick-key / proposal-image-dim / spec)
│   └── agents/               # Agent 协作文档 (issue-tracker / domain)
├── utils/
│   ├── moetranApi.js         # REST API 服务模块 (Token 提取、多页分页、统计计算与飞书行构建引擎)
│   └── feishuSync.js         # 飞书 Bitable 同步模块 (Token/记录快照缓存、批量写入、字段自动创建)
├── img/
│   ├── cotton.png            # 插件主图标 (棉花)
│   ├── icon.png              # 默认浅色图标
│   ├── icon-white.png        # 默认深色图标
│   └── screenshots/          # 功能演示截图与 GIF 目录
├── tests/
│   ├── theme.spec.mjs        # 主题与挂件 Playwright E2E 自动化测试
│   ├── mwiki.spec.mjs        # 梗百科弹窗 Playwright E2E 自动化测试
│   └── feishu-rows-check.mjs # 飞书行构建业务逻辑单元测试 (14 项)
├── AGENTS.md                 # AI Agent 开发指南与架构规范
├── README.md                 # 项目说明文档 (简体中文)
├── README.en.md              # 项目说明文档 (英文)
└── README.ja.md              # 项目说明文档 (日文)
```

---

## ✦ 技术细节与 API (Technical Specifications)

- **Manifest**: Chrome Extension Manifest V3 (`"type": "module"`)
- **API 交互接口 (Moetran)**:
  - `GET /v1/user/info`: 用户信息与团队身份
  - `GET /v1/user/projects?page=1&limit=100`: 全量分页项目列表 (`X-PAGINATION-COUNT`)
  - `GET /v1/user/projects?page=1&limit=20`: 轻量版第一页，供快速同步场景使用
  - `GET /v1/teams/{teamId}/projects`: 种植园全量项目列表（30 秒内存缓存）
  - `GET /v1/projects/{id}/users`: 项目成员列表（图源 / 参与人员），并行批量拉取
  - `MOJi 辞書 API`: `https://api.mojidict.com/app/mojidict/api/v2/search/all` & `v1/word/detailInfo`
  - `Weblio API`: `https://www.weblio.jp/content/` (Service Worker 后台代理请求并清洗)
  - `萌娘百科 (Moegirl Wiki)`: `https://zh.moegirl.org.cn/index.php?search=` (Service Worker 提取导言/摘要/首图)
  - `Pixiv 百科事典 (Pixiv Dic)`: `https://dic.pixiv.net/a/` & `https://dic.pixiv.net/search` (原生解析释义与 OGP 插图)
- **飞书 Bitable API**:
  - `POST /open-apis/auth/v3/tenant_access_token/internal`: 获取应用凭证，自动缓存至过期前 60 秒
  - `GET /open-apis/bitable/v1/apps/{token}/tables/{id}/fields`: 字段 Schema 校验与自动补全
  - `GET .../records?page_size=500`: 全量记录快照（60 秒内存缓存，凭证变更时自动失效）
  - `POST .../records/batch_update`: 批量更新已有行（至多 1 次请求处理全部漫画）
  - `POST .../records/batch_create`: 批量新建行（至多 1 次请求）
- **网络规则 (declarativeNetRequest)**:
  - 通过 `rules.json` 给 `*m-t.pics*` 与 `*moetran.com/avatars*` 补充 Referer 与 Origin 请求头，消除 403 跨域阻断。
- **自动化测试**:
  - `node tests/feishu-rows-check.mjs`: 飞书行构建业务逻辑单元测试（14 项，含话数选取、状态判定、批量字段适配）
  - `npx playwright test tests/theme.spec.mjs tests/mwiki.spec.mjs`: E2E 主题、挂件与梗百科测试

---

## ✦ 隐私与开源许可证 (Privacy & License)

- **隐私政策**：详见 [Privacy Policy.md](docs/Privacy%20Policy.md)。插件没有自己的服务器；其中说明了哪些数据保存在本地（飞书 App Secret 为明文）、会发送给哪些服务，以及如何清除。
- **开源许可证**：本项目采用 [MIT License](LICENSE) 许可证。


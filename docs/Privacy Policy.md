# 隐私政策 · Privacy Policy

生效日期 / Effective date: 2026-12-26

[中文](#中文) · [English](#english)

## 中文

本政策适用于浏览器扩展「种植园尨译助手」（以下简称「插件」），由 OuKaTsuki 开发和维护。

**概要**：插件没有自己的服务器，开发者不会收到你的任何数据。插件不含统计、广告或跟踪代码。数据只保存在你的浏览器中，或在下文列出的情况下发送给对应的服务。

### 保存在你浏览器中的数据

| 数据 | 用途 | 保存方式 |
| --- | --- | --- |
| 尨译登录 Token | 以你的身份读取尨译数据 | 保存在 moetran.com 网站自己的 Cookie 中。插件每次使用时读取，不另外保存副本 |
| 用户资料（用户名、头像、团队身份） | 在弹窗中显示 | 浏览器本地存储 |
| 统计缓存（项目名称、句数、进度、更新时间） | 打开弹窗时立即显示 | 浏览器本地存储 |
| 飞书配置（App ID、App Secret、App Token、Table ID） | 连接你的飞书多维表格 | 浏览器本地存储，**明文** |
| 飞书临时访问令牌 | 避免每次同步都重新获取 | 浏览器本地存储，明文，通常约 2 小时后失效 |
| 界面设置（主题、窗口位置、符号快捷键） | 记住你的偏好 | 浏览器本地存储 |
| 标签页当前打开的项目，以及暂时无法识别所属项目的翻译页地址 | 判断你是否离开了项目 | 浏览器会话存储，关闭浏览器后清除 |
| 翻译目标与所属项目的对应关系（仅 ID） | 识别翻译页属于哪个项目，避免重复查询 | 浏览器会话存储，关闭浏览器后清除 |
| 登录是否已被尨译拒绝的标记（不含 Token） | 登录失效后停止定时刷新 | 浏览器会话存储，关闭浏览器后清除 |
| 弹窗中手动同步的步骤、数量和结果（含失败原因） | 显示同步进度，重新打开弹窗时接着显示 | 浏览器会话存储，结果显示后删除，或关闭浏览器后清除 |

> **注意**：飞书 App Secret 没有加密。能够使用你的电脑或浏览器配置文件的人和程序，都可能读取它。请只为应用授予必要的权限；如果怀疑泄露，请在飞书开放平台重置 App Secret。

### 插件会访问的外部服务

| 服务 | 何时访问 | 发送的内容 |
| --- | --- | --- |
| 尨译（`api.moetran.com`） | 打开尨译页面、刷新或查看统计、同步飞书时，以及浏览器运行期间的定时刷新 | 登录 Token，以及要查询的项目、文件或团队 ID |
| 尨译图片服务（`m-t.pics`） | 显示头像时 | 头像地址 |
| 飞书（`open.feishu.cn`） | 填写飞书配置后进行同步时 | App ID 和 App Secret；漫画名、最新话数、当前话数、状态，以及图源和参与人员的名称 |
| MOJi 辞書（`mojidict.com`） | 你使用日中 / 中日查询时 | 查询词 |
| Weblio（`weblio.jp`） | 你使用日日查询时 | 查询词 |
| 维基媒体（`wikimedia.org`、`wikipedia.org`） | Weblio 词条含有存放在这些网站的图片时 | 图片地址 |
| 萌娘百科（`moegirl.org.cn`） | 你查询萌娘百科时 | 查询词 |
| Pixiv 百科（`dic.pixiv.net`） | 你查询 Pixiv 百科时 | 查询词 |

- 与访问普通网页一样，这些服务会看到你的 IP 地址和浏览器信息。它们如何处理数据，以各自的隐私政策为准。
- 辞書和百科结果中的图片由你的浏览器直接加载。Weblio 词条的图片只会来自 `weblio.jp`、`wikimedia.org` 或 `wikipedia.org`；百科图片来自对应网站在词条页中指定的地址。
- 写入飞书的内容包括其他项目成员的名称。能够访问该表格的人都可以看到。

### 何时会同步到飞书

没有填写 App ID 和 App Secret 时，插件不会向飞书发送任何数据。填写后：

- **自动同步**：当标签页离开一个属于种植园汉化组的项目时，插件会同步该项目所属漫画的进度。离开包括关闭标签页、打开另一个项目，或前往其他页面。同步前不会再次询问。
- **手动同步**：你点击网页中的「同步飞书」，或弹窗中的同步按钮时。

要停止自动同步，请清除飞书配置。

### 如何清除数据

- **飞书配置和临时令牌**：打开插件弹窗，在「飞书多维表格同步配置」中点击「清除」。
- **用户资料和统计缓存**：在 moetran.com 退出登录，插件会自动清除。
- **全部本地数据**：在浏览器中移除插件。
- **已写入飞书的数据**：清除本地数据不会影响飞书表格，请在飞书中删除。

### 政策变更与联系方式

政策更新后会在本页面发布，并修改生效日期。历史版本可在本项目的 Git 提交记录中查看。

如有疑问，请联系 fxw13009362185@outlook.com。

## English

This policy applies to the browser extension 种植园尨译助手 (the "Extension"), developed and maintained by OuKaTsuki.

**Summary**: The Extension has no server of its own, and the developer does not receive any of your data. It contains no analytics, advertising or tracking code. Data stays in your browser or is sent to the services listed below in the situations described.

### Data stored in your browser

| Data | Purpose | How it is stored |
| --- | --- | --- |
| Moetran login token | Reading Moetran data on your behalf | In moetran.com's own cookie. The Extension reads it when needed and keeps no copy |
| User profile (name, avatar, team role) | Shown in the popup | Browser local storage |
| Cached statistics (project names, sentence counts, progress, update time) | Shown as soon as the popup opens | Browser local storage |
| Feishu settings (App ID, App Secret, App Token, Table ID) | Connecting to your Feishu Bitable | Browser local storage, **in plain text** |
| Temporary Feishu access token | Avoids requesting a new one for every sync | Browser local storage, in plain text; usually expires after about 2 hours |
| Interface settings (theme, window positions, symbol shortcuts) | Remembering your preferences | Browser local storage |
| The project open in each tab, and the address of translator pages whose project could not be identified yet | Detecting when you leave a project | Browser session storage, cleared when the browser closes |
| Which project each translation target belongs to (IDs only) | Identifying the project of a translator page without repeated requests | Browser session storage, cleared when the browser closes |
| Whether Moetran has rejected the current login (does not contain the token) | Stopping scheduled refreshes once the login is no longer valid | Browser session storage, cleared when the browser closes |
| Step, counts and result (including the failure reason) of a sync started from the popup | Showing sync progress, also after the popup is reopened | Browser session storage, deleted once the result has been shown or when the browser closes |

> **Note**: The Feishu App Secret is not encrypted. People and programs with access to your computer or browser profile may be able to read it. Give the Feishu app only the permissions it needs, and reset the App Secret in the Feishu developer console if you think it has leaked.

### External services

| Service | When it is contacted | What is sent |
| --- | --- | --- |
| Moetran (`api.moetran.com`) | When you open a Moetran page, refresh or view statistics, or sync to Feishu, and on a schedule while the browser is running | The login token and the IDs of the projects, files or teams being read |
| Moetran images (`m-t.pics`) | When an avatar is shown | The avatar address |
| Feishu (`open.feishu.cn`) | When syncing, after you have entered Feishu settings | App ID and App Secret; manga title, latest and current chapter, status, and the names of the image provider and participants |
| MOJi (`mojidict.com`) | When you look up Japanese–Chinese words | The search term |
| Weblio (`weblio.jp`) | When you look up Japanese definitions | The search term |
| Wikimedia (`wikimedia.org`, `wikipedia.org`) | When a Weblio entry contains images hosted there | The image address |
| Moegirlpedia (`moegirl.org.cn`) | When you search Moegirlpedia | The search term |
| Pixiv Encyclopedia (`dic.pixiv.net`) | When you search the Pixiv Encyclopedia | The search term |

- As with any website, these services can see your IP address and browser information. Their own privacy policies apply.
- Images in dictionary and encyclopedia results are loaded directly by your browser. Images in Weblio entries only come from `weblio.jp`, `wikimedia.org` or `wikipedia.org`; encyclopedia images come from the address the respective site gives on its entry page.
- Data written to Feishu includes the names of other project members and is visible to anyone with access to the table.

### When data is synced to Feishu

Nothing is sent to Feishu until you enter an App ID and App Secret. After that:

- **Automatic sync**: When a tab leaves a project that belongs to the 种植园汉化组 team, the Extension syncs the progress of that project's manga. Leaving means closing the tab, opening another project or going to another page. You are not asked again before each sync.
- **Manual sync**: When you click 同步飞书 on the page or a sync button in the popup.

To stop automatic sync, clear the Feishu settings.

### How to delete data

- **Feishu settings and temporary token**: Open the popup and click 清除 under 飞书多维表格同步配置.
- **User profile and cached statistics**: Sign out of moetran.com; the Extension then deletes them.
- **All local data**: Remove the Extension from your browser.
- **Data already written to Feishu**: Deleting local data does not affect the Feishu table. Delete it in Feishu.

### Changes and contact

Updates are published on this page with a new effective date. Earlier versions are available in the project's Git history.

Questions: fxw13009362185@outlook.com

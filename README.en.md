# <img src="img/cotton.png" width="32" height="32" valign="middle" alt="cotton"> Zhongzhiyuan Moetran Helper (种植园尨译助手)

[简体中文](README.md) | **English** | [日本語](README.ja.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install-4285F4.svg?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/dmhiaoiooempjolchnmieedagkjcbbkk)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue.svg)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform: Chrome](https://img.shields.io/badge/Platform-Chrome%20%2F%20Edge-orange.svg)](https://www.google.com/chrome/)
[![Privacy Policy](https://img.shields.io/badge/Privacy-Policy-purple.svg)](docs/Privacy%20Policy.md)

**Zhongzhiyuan Moetran Helper** is a polished, automated browser extension (Chrome Manifest V3) built for members of the [Moetran (尨译)](https://moetran.com) translation platform, especially those in the Zhongzhiyuan scanlation group (种植园汉化组).

It detects your login status automatically, tracks translation and proofreading progress accurately, and comes with **built-in Japanese dictionaries (MOJi + Weblio)**, a **quick input panel for common Japanese symbols**, **flicker-free theme switching (Anti-FOUC)**, a **Dynamic Island-style floating widget**, and **one-click work reports**.

---

## ✦ Features

- ❖ **Comprehensive Work Statistics**
  - **All-project totals**: Automatically walks through every page of the API to give an exact count of all projects you have ever joined, and of those belonging to Zhongzhiyuan.
  - **Detailed tracking of the 20 most recent projects**: Sentence counts (translated / proofread), completion rates, and status distribution are based on your 20 most recent projects.
  - **Live status of the current project**: When you are inside a project on the website, the floating widget reads its live progress and can generate a report for that project alone.
  - **Double 100% rule**: A project counts as Finished only when translation and proofreading have **both reached 100%**.

- ❖ **Built-in Japanese Dictionaries, Meme Encyclopedias, and Symbol Tools**
  - **MOJi Dictionary (Japanese–Chinese / Chinese–Japanese)**: Look up a word to get its kana, pronunciation, pitch accent, detailed Chinese definitions, and selected bilingual example sentences.
  - **Weblio Kokugo (Japanese–Japanese)**: Parses Weblio entries natively, providing authoritative Japanese definitions and a direct link to the source page.
  - **Meme encyclopedias (Moegirlpedia / Pixiv Encyclopedia)**: Two built-in sources, **Moegirlpedia (萌娘百科)** and **Pixiv Encyclopedia (ピクシブ百科事典)**. Entry introductions / summaries and lead images are extracted automatically, and selected text can be looked up in one click.
  - **Japanese symbol panel (`mt-action-jsym`)**: Preset Japanese brackets (`「」` `『』` `【】`), punctuation (`・` `…` `〜`), and special marks. Click one to insert it at the cursor of the current input field while keeping the selection and focus (compatible with React / Vue data binding).
  - **Draggable standalone windows**: The dictionary, meme encyclopedia, and symbol panel can all be dragged, and their positions are remembered (`mt-jdict-pos` / `mt-mwiki-pos` / `mt-jsym-pos`).

- ❖ **Flicker-free Themes and Minimalist UI**
  - **Three theme modes**: **System**, **Dark** (forced), and **Light** (forced).
  - **Anti-FOUC preloading**: Sets the `data-mt-theme` attribute on `<html>` at `document_start`, eliminating the flash on page load.
  - **Dynamic Island-style floating widget**: Embedded in `moetran.com` pages, with Pointer Events dragging and edge snapping, overflow protection at screen edges, and a smooth secondary menu.

- ❖ **Efficient Reporting and Network Improvements**
  - **One-click work report**: Generates a Markdown report that follows the team's format (overall statistics / current project statistics) and copies it to the clipboard.
  - **Avatar hotlink fix**: Uses MV3 `declarativeNetRequest` to adjust request headers automatically, resolving cross-origin 403 errors for `m-t.pics` images.

- ❖ **Feishu Bitable Sync**
  - **Quick progress update**: Syncs the progress of the 10 manga you worked on most recently to a Feishu Bitable in one click, automatically filling in manga title → latest chapter / chapter in progress / status / raw provider / participants.
  - **Full initial import**: Imports all projects of the Zhongzhiyuan group in one go and creates any missing fields automatically.
  - **Single-project sync**: While you are viewing a project on the website, the latest progress of that manga can be synced to Feishu in real time.
  - **Chapter selection engine**: Identifies the latest chapter and the chapter in progress from the platform's project status (in progress / completed / scheduled for deletion) and the chapter name (normalizing Traditional Chinese and full-width numerals, and handling suffixed variants and text-only names such as 番外篇, "side story").
  - **Performance**: Parallel fetching of member information, short-term caching of Feishu records and tokens, and batched writes through Bitable `batch_update` / `batch_create` cut "Update progress" (更新进度) from minutes to **under 10 seconds**.

---

## ✦ Screenshots

<details open>
<summary><b>▸ Extension Popup and Dynamic Island-style Floating Capsule</b></summary>
<br>

| Popup Dashboard | Dynamic Island-style Floating Capsule Widget |
| :---: | :---: |
| <img src="img/screenshots/popup.png" width="380" alt="Popup interface"> | ![Floating widget interface](img/screenshots/widget.gif) |
| *Overall statistics, the 20 most recent projects, and step-by-step diagnostics* | *Capsule interaction and smooth secondary menu* |

</details>

<details open>
<summary><b>▸ Built-in Japanese Dictionaries (MOJi + Weblio)</b></summary>
<br>

| Japanese Dictionary Window (MOJi Japanese–Chinese / Weblio Japanese–Japanese) |
| :---: |
| ![Japanese dictionary interface](img/screenshots/dictionary.png) |
| *Kana, pronunciation, example sentences, and authoritative Japanese definitions* |

</details>

<details open>
<summary><b>▸ Built-in Meme Encyclopedias (Moegirlpedia + Pixiv Encyclopedia)</b></summary>
<br>

| Meme Encyclopedia Window (Moegirlpedia / Pixiv Encyclopedia) |
| :---: |
| ![Meme encyclopedia interface](img/screenshots/mwiki.png) |
| *Introductions, illustrated summaries, and external links for internet memes and ACG terms, with one-click lookup of selected text* |

</details>

<details open>
<summary><b>▸ Quick Input Panel for Common Japanese Symbols</b></summary>
<br>

| Quick Insertion from the Japanese Symbols Panel | Custom Shortcuts |
| :---: | :---: |
| ![Quick Japanese symbol input](img/screenshots/Symbol.gif) | ![Custom symbol shortcuts](img/screenshots/symbol_shortcut.gif) |
| *Click a symbol to insert it at the cursor of the current input field, keeping the selection and focus* | *Click ⚙ to change the symbol or re-record the keys of any of the 5 shortcuts, then insert symbols straight from the keyboard* |

</details>

<details open>
<summary><b>▸ Live Statistics Modal for the Current Project (No Project Open / Project Open)</b></summary>
<br>

| No Project Open (Default Prompt) | Project Open (Sentences / Progress / Report) |
| :---: | :---: |
| <img src="img/screenshots/project_stats1.png" width="360" alt="No project open"> | <img src="img/screenshots/project_stats2.png" width="360" alt="Project open"> |
| *Prompts you to go to the project list* | *Live sentence counts, completion rates, and a project-specific report* |

</details>

<details open>
<summary><b>▸ Feishu Sync Progress</b></summary>
<br>

| Progress and Result of a Manual Sync |
| :---: |
| ![Feishu sync progress](img/screenshots/feishu_sync.gif) |
| *After you click "Update Progress" (更新进度), the button shows the current step, the count, and a progress bar. The result stays until you click the popup* |

</details>

<details open>
<summary><b>▸ Dimmed Source Image on the Translation Page (Dark Mode)</b></summary>
<br>

| Before | After |
| :---: | :---: |
| ![Before](img/screenshots/image_dim_before.png) | ![After](img/screenshots/image_dim_after.png) |

*In dark mode, the source image is dimmed to 80% brightness and its backdrop turns dark. Markers and translations are not affected*

</details>

<details>
<summary><b>▸ Theme Comparison (Dark / Light)</b></summary>
<br>

| Forced Dark Mode | Forced Light Mode |
| :---: | :---: |
| ![Dark mode](img/screenshots/theme_dark.png) | ![Light mode](img/screenshots/theme_light.png) |

</details>

---

## ✦ Quick Start

**Recommended**: Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/dmhiaoiooempjolchnmieedagkjcbbkk), then go straight to step 3. To install from source instead, follow all the steps below:

1. **Download the source code**:
   ```bash
   git clone https://github.com/CderF/Moeflow-extend.git
   ```
2. **Load the extension**:
   - Open Chrome / Edge and go to `chrome://extensions/`
   - Turn on **Developer mode** in the top-right corner
   - Click **Load unpacked** in the top-left corner and select the `Moeflow-extend` folder
3. **Start using it**:
   - Open [moetran.com](https://moetran.com) in your browser and log in, then click the extension icon or the floating widget in the bottom-right corner of the page.

---

## ✦ Directory Structure

```text
Moeflow-extend/
├── manifest.json             # Chrome Extension Manifest V3 configuration
├── background.js             # Service Worker (stats refresh, API relay, dictionary/meme encyclopedia proxy, Feishu sync scheduling)
├── content.js                # Content Script (floating capsule widget, dictionary window, meme encyclopedia, symbol panel, single-project stats)
├── content.css               # Styles for the widget, dictionary/encyclopedia windows, symbol panel, and modals (iOS Dynamic Island style)
├── popup.html                # Extension popup HTML view
├── popup.js                  # Extension popup logic (data rendering and diagnostics)
├── popup.css                 # Extension popup styles (Apple SF-style design tokens)
├── theme-preloader.js        # Flicker-free theme preloader for web pages (document_start)
├── popup-theme-preloader.js  # Flicker-free theme preloader for the popup
├── moetran-theme.css         # Custom theme stylesheet for the Moetran website
├── rules.json                # declarativeNetRequest rules that modify the avatar Referer
├── docs/
│   ├── Privacy Policy.md     # Extension privacy policy
│   ├── proposals/            # Proposals and specs (proposal-quick-key / proposal-image-dim / spec)
│   └── agents/               # Agent collaboration docs (issue-tracker / domain)
├── utils/
│   ├── moetranApi.js         # REST API module (token extraction, pagination, statistics, Feishu row-building engine)
│   └── feishuSync.js         # Feishu Bitable sync module (token/record snapshot cache, batch writes, automatic field creation)
├── img/
│   ├── cotton.png            # Main extension icon (cotton)
│   ├── icon.png              # Default light icon
│   ├── icon-white.png        # Default dark icon
│   └── screenshots/          # Feature screenshots and GIFs
├── tests/
│   ├── theme.spec.mjs        # Playwright E2E tests for themes and the widget
│   ├── mwiki.spec.mjs        # Playwright E2E tests for the meme encyclopedia window
│   └── feishu-rows-check.mjs # Unit tests for Feishu row-building logic (14 cases)
├── AGENTS.md                 # AI agent development guide and architecture conventions
├── README.md                 # Project documentation (Simplified Chinese)
├── README.en.md              # Project documentation (English)
└── README.ja.md              # Project documentation (Japanese)
```

---

## ✦ Technical Specifications

- **Manifest**: Chrome Extension Manifest V3 (`"type": "module"`)
- **API endpoints (Moetran)**:
  - `GET /v1/user/info`: User information and team role
  - `GET /v1/user/projects?page=1&limit=100`: Full paginated project list (`X-PAGINATION-COUNT`)
  - `GET /v1/user/projects?page=1&limit=20`: Lightweight first page for quick sync
  - `GET /v1/teams/{teamId}/projects`: Full Zhongzhiyuan project list (30-second in-memory cache)
  - `GET /v1/projects/{id}/users`: Project members (raw provider / participants), fetched in parallel batches
  - `MOJi Dictionary API`: `https://api.mojidict.com/app/mojidict/api/v2/search/all` & `v1/word/detailInfo`
  - `Weblio API`: `https://www.weblio.jp/content/` (requested through the Service Worker, then cleaned up)
  - `Moegirlpedia (萌娘百科)`: `https://zh.moegirl.org.cn/index.php?search=` (introduction / summary / lead image extracted by the Service Worker)
  - `Pixiv Encyclopedia (Pixiv Dic)`: `https://dic.pixiv.net/a/` & `https://dic.pixiv.net/search` (native parsing of definitions and OGP images)
- **Feishu Bitable API**:
  - `POST /open-apis/auth/v3/tenant_access_token/internal`: Obtains the app credential, cached automatically until 60 seconds before expiry
  - `GET /open-apis/bitable/v1/apps/{token}/tables/{id}/fields`: Validates the field schema and creates missing fields
  - `GET .../records?page_size=500`: Snapshot of all records (60-second in-memory cache, invalidated automatically when credentials change)
  - `POST .../records/batch_update`: Updates existing rows in bulk (at most 1 request for all manga)
  - `POST .../records/batch_create`: Creates new rows in bulk (at most 1 request)
- **Network rules (declarativeNetRequest)**:
  - `rules.json` adds Referer and Origin request headers for `*m-t.pics*` and `*moetran.com/avatars*`, eliminating cross-origin 403 errors.
- **Automated tests**:
  - `node tests/feishu-rows-check.mjs`: Unit tests for Feishu row-building logic (14 cases, covering chapter selection, status determination, and batch field adaptation)
  - `npx playwright test tests/theme.spec.mjs tests/mwiki.spec.mjs`: E2E tests for themes, the widget, and the meme encyclopedia

---

## ✦ Privacy & License

- **Privacy policy**: See [Privacy Policy.md](docs/Privacy%20Policy.md). The extension has no server of its own; the policy explains what is stored locally (the Feishu App Secret in plain text), which services data is sent to, and how to delete it.
- **License**: This project is licensed under the [MIT License](LICENSE).

/**
 * Moetran Plantation Helper - Content Script
 * Injected into https://moetran.com/dashboard/*
 */

console.log("[种植园尨译助手] Content script loaded on Moetran Dashboard.");

// The background script reads the auth token from the site cookie by itself;
// the page only reports that it was loaded, plus the profile it displays.
function syncAccount() {
  // User profile extraction from localStorage or DOM
  let userProfile = null;
  try {
    const rawUser = localStorage.getItem("user") || localStorage.getItem("userInfo") || localStorage.getItem("user_info");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      userProfile = {
        name: parsed.name || parsed.nickname || parsed.username || parsed.email || "",
        avatar: parsed.avatar || parsed.avatar_url || parsed.avatarUrl || ""
      };
    }
  } catch (e) {
    // Ignore JSON parse error
  }

  // Fallback to DOM elements if userProfile avatar or name missing
  if (!userProfile || !userProfile.avatar || !userProfile.name) {
    const avatarImg = document.querySelector('img[src*="avatar"], header img, .avatar img, [class*="avatar"] img');
    const nameElem = document.querySelector('.user-name, .username, header [class*="name"], .user-info span');

    if (avatarImg || nameElem) {
      userProfile = {
        name: (userProfile && userProfile.name) ? userProfile.name : (nameElem ? nameElem.innerText.trim() : ""),
        avatar: (userProfile && userProfile.avatar) ? userProfile.avatar : (avatarImg ? avatarImg.src : "")
      };
    }
  }

  // Convert avatar URL to Base64 in page context for 100% anti-hotlinking protection
  const sendProfileMessage = () => {
    const hasProfile = userProfile && (userProfile.name || userProfile.avatar);
    safeSendMessage({ type: "PAGE_LOADED", userProfile: hasProfile ? userProfile : null }, (res) => {
      if (res && res.success) {
        console.log("[种植园尨译助手] Account data synced.");
      }
    });
  };

  if (userProfile && userProfile.avatar && !userProfile.avatar.startsWith("data:image/")) {
    const rawAvatarUrl = userProfile.avatar;
    fetch(rawAvatarUrl)
      .then(res => res.ok ? res.blob() : null)
      .then(blob => {
        if (!blob) return null;
        return new Promise(resolve => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result || null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      })
      .then(base64 => {
        if (base64 && base64.startsWith("data:image/")) {
          userProfile.avatar = base64;
        } else {
          try {
            const avatarImg = document.querySelector('img[src*="avatar"], header img, .avatar img, [class*="avatar"] img');
            if (avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0) {
              const canvas = document.createElement("canvas");
              canvas.width = avatarImg.naturalWidth;
              canvas.height = avatarImg.naturalHeight;
              const ctx = canvas.getContext("2d");
              ctx.drawImage(avatarImg, 0, 0);
              const dataUrl = canvas.toDataURL("image/png");
              if (dataUrl && dataUrl.startsWith("data:image/")) {
                userProfile.avatar = dataUrl;
              }
            }
          } catch (e) { }
        }
        sendProfileMessage();
      })
      .catch(() => sendProfileMessage());
  } else {
    sendProfileMessage();
  }
}

// After the extension is reloaded or updated, scripts in open pages lose access to chrome.* APIs
function isExtensionAlive() {
  return typeof chrome !== "undefined" && !!(chrome.runtime && chrome.runtime.id);
}

function showReloadNotice() {
  if (document.getElementById("mt-reload-notice")) return;
  const notice = document.createElement("div");
  notice.id = "mt-reload-notice";
  notice.setAttribute("role", "alert");
  // Inline styles: the extension's stylesheet may be gone together with the old version
  notice.style.cssText = "position:fixed; top:20px; left:50%; transform:translateX(-50%); z-index:100000; display:flex; align-items:center; gap:12px; padding:10px 14px; border-radius:12px; background:#1c1c1e; color:#fff; font:13px/1.4 -apple-system, sans-serif; box-shadow:0 8px 24px rgba(0,0,0,0.3);";
  notice.innerHTML = `
    <span>种植园尨译助手已重新加载，请刷新页面后继续使用</span>
    <button type="button" style="border:none; border-radius:8px; padding:5px 12px; background:#0a84ff; color:#fff; font:inherit; cursor:pointer;">刷新页面</button>
  `;
  notice.querySelector("button").addEventListener("click", () => location.reload());
  document.body.appendChild(notice);
}

function savePosition(key, pos) {
  if (isExtensionAlive()) chrome.storage.local.set({ [key]: pos });
}

/**
 * Safely send a message to the background script, handling disconnected extension context.
 */
function safeSendMessage(message, callback) {
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id) {
    try {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError) {
          const errMsg = chrome.runtime.lastError.message;
          // Suppress benign warning when tab is closed/navigated before async response completes
          if (!errMsg.includes("message channel closed")) {
            console.warn("[种植园尨译助手] 消息发送警告:", errMsg);
          }
          if (callback) callback(null);
        } else {
          if (callback) callback(res);
        }
      });
    } catch (e) {
      console.warn("[种植园尨译助手] 扩展上下文已失效:", e);
      if (callback) callback(null);
    }
  } else {
    showReloadNotice();
    if (callback) callback(null);
  }
}

// 2. Inject In-Page Floating Widget — Main Capsule + Sub-Capsule Menu

// Full symbol set for the Japanese Symbols panel (also the pool for shortcut slots)
const JSYM_LIST = [
  '♥', '♡', '♪', '☆', '★', '※', '…', '「', '」', '『', '』', '、',
  '﹏﹏', '‧', '︿', '﹀', '～', '|', '{', '}', '《', '》',
  '↑', '↓', '←', '→', '?', '●', '【', '】', '〰️', '„', '“', '〝', '〟'
];

function initFloatingWidget() {
  if (document.getElementById("mt-floating-widget-root")) return;

  const iconUrl = typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL("img/icon.png") : "";
  const iconWhiteUrl = typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL("img/icon-white.png") : "";

  const container = document.createElement("div");
  container.id = "mt-floating-widget-root";
  container.innerHTML = `
    <button class="mt-floating-trigger" id="mt-floating-trigger-btn">
      <div class="mt-icon-box">
        <img class="mt-icon-light" src="${iconUrl}" alt="Icon" />
        <img class="mt-icon-dark"  src="${iconWhiteUrl}" alt="Icon" />
      </div>
      <span id="mt-floating-btn-text">种植园尨译助手</span>
    </button>

    <!-- Sub-capsule menu: populated by JS from SUB_ACTIONS array -->
    <div class="mt-sub-menu" id="mt-sub-menu"></div>

    <!-- Level-2 Theme Options Menu (Horizontal Pill Group) -->
    <div class="mt-level2-menu" id="mt-theme-level2-menu">
      <button class="mt-level2-capsule" data-theme-mode="system" id="mt-theme-opt-system">
        <span class="mt-level2-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z"/></svg>
        </span>
        <span>跟随系统</span>
        <span class="mt-checkmark-icon">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
        </span>
      </button>
      <button class="mt-level2-capsule" data-theme-mode="dark" id="mt-theme-opt-dark">
        <span class="mt-level2-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </span>
        <span>强制深色</span>
        <span class="mt-checkmark-icon">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
        </span>
      </button>
      <button class="mt-level2-capsule" data-theme-mode="light" id="mt-theme-opt-light">
        <span class="mt-level2-icon">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
        </span>
        <span>强制浅色</span>
        <span class="mt-checkmark-icon">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
        </span>
      </button>
    </div>


    <!-- Stats modal: kept as-is, triggered via the stats sub-capsule -->
    <div class="mt-stat-modal" id="mt-stat-modal-box">
      <div class="mt-modal-header">
        <div class="mt-modal-title">
          <span id="mt-modal-title-text">
            <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
            </svg>
            种植园汉化组 - 工作统计
          </span>
        </div>
        <button class="mt-modal-close" id="mt-modal-close-btn">&times;</button>
      </div>
      <div class="mt-modal-body" id="mt-modal-body-content">
        <div style="text-align:center; padding: 24px 0; color:var(--mt-text-sub); font-size: 13px;">
          加载统计数据中...
        </div>
      </div>
      <div class="mt-modal-footer">
        <button class="mt-btn mt-btn-secondary" id="mt-refresh-btn">
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
            <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
          </svg>
          刷新
        </button>
        <button class="mt-btn mt-btn-secondary" id="mt-sync-feishu-btn" title="同步当前漫画进度至飞书多维表格">
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          同步飞书
        </button>
        <button class="mt-btn mt-btn-primary" id="mt-copy-report-btn">
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
          </svg>
          复制简报
        </button>
      </div>
    </div>

    <!-- Japanese Dictionary Modal Window (Weblio) -->
    <div class="mt-jdict-modal" id="mt-jdict-modal-box">
      <div class="mt-jdict-header" id="mt-jdict-header">
        <div class="mt-jdict-title">
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
          </svg>
          <span>日语辞書</span>
        </div>
        <button class="mt-jdict-close" id="mt-jdict-close-btn">&times;</button>
      </div>

      <div class="mt-jdict-search-section">
        <div class="mt-jdict-tabs" id="mt-jdict-tabs">
          <button class="mt-jdict-tab mt-active" data-dict-type="cjjc" id="mt-tab-cjjc">日中 / 中日 (MOJi)</button>
          <button class="mt-jdict-tab" data-dict-type="ja" id="mt-tab-ja">日日 (Weblio国語)</button>
        </div>
        <div class="mt-jdict-search-box">
          <input type="text" class="mt-jdict-input" id="mt-jdict-input" placeholder="输入日语单词 / 假名 / 汉字..." autocomplete="off" />
          <button class="mt-jdict-search-btn" id="mt-jdict-search-btn">
            <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            搜索
          </button>
        </div>
      </div>

      <div class="mt-jdict-body" id="mt-jdict-body">
        <div class="mt-jdict-placeholder">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="36" height="36" style="opacity:0.4; margin-bottom:10px;">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <div>在上方输入框输入词汇，查询 MOJi 辞書 (日中) / Weblio (日日) 释义</div>
        </div>
      </div>
    </div>

    <!-- Japanese Symbols Panel -->
    <div class="mt-jsym-modal" id="mt-jsym-modal-box">
      <div class="mt-jsym-header" id="mt-jsym-header">
        <div class="mt-jsym-title">
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="currentColor" width="15" height="15"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>
          <span>日文符号</span>
        </div>
        <div class="mt-jsym-header-actions">
          <button class="mt-jsym-edit-btn" id="mt-jsym-edit-btn" title="自定义快捷键">⚙</button>
          <button class="mt-jsym-close" id="mt-jsym-close-btn">&times;</button>
        </div>
      </div>
      <div class="mt-jsym-hint" id="mt-jsym-hint"></div>
      <div class="mt-jsym-body" id="mt-jsym-body"></div>
    </div>

    <!-- Meme Encyclopedia Modal Window (Moegirl & Pixiv) -->
    <div class="mt-mwiki-modal" id="mt-mwiki-modal-box">
      <div class="mt-mwiki-header" id="mt-mwiki-header">
        <div class="mt-mwiki-title">
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
          <span>梗百科</span>
        </div>
        <button class="mt-mwiki-close" id="mt-mwiki-close-btn">&times;</button>
      </div>

      <div class="mt-mwiki-search-section">
        <div class="mt-mwiki-tabs" id="mt-mwiki-tabs">
          <button class="mt-mwiki-tab mt-active" data-wiki-type="moegirl" id="mt-tab-moegirl">萌娘百科 (zh.moegirl)</button>
          <button class="mt-mwiki-tab" data-wiki-type="pixiv" id="mt-tab-pixiv">Pixiv百科 (dic.pixiv)</button>
        </div>
        <div class="mt-mwiki-search-box">
          <input type="text" class="mt-mwiki-input" id="mt-mwiki-input" placeholder="输入网络梗 / ACG 词条..." autocomplete="off" />
          <button class="mt-mwiki-search-btn" id="mt-mwiki-search-btn">
            <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            搜索
          </button>
        </div>
      </div>

      <div class="mt-mwiki-body" id="mt-mwiki-body">
        <div class="mt-mwiki-placeholder">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="36" height="36" style="opacity:0.4; margin-bottom:10px;">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <div>在上方输入框输入网络梗或词条，查询 萌娘百科 / Pixiv 百科事典 释义</div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(container);

  // Every feature starts with a click in the widget; only closing a window still works without the extension
  container.addEventListener("click", (e) => {
    if (isExtensionAlive() || e.target.closest("[id$='-close-btn']")) return;
    e.preventDefault();
    e.stopPropagation();
    showReloadNotice();
  }, true);

  const triggerBtn = document.getElementById("mt-floating-trigger-btn");
  const subMenu = document.getElementById("mt-sub-menu");
  const modalBox = document.getElementById("mt-stat-modal-box");
  const closeBtn = document.getElementById("mt-modal-close-btn");
  const refreshBtn = document.getElementById("mt-refresh-btn");
  const copyBtn = document.getElementById("mt-copy-report-btn");

  // Japanese Dictionary DOM references
  const jdictModalBox = document.getElementById("mt-jdict-modal-box");
  const jdictHeader = document.getElementById("mt-jdict-header");
  const jdictCloseBtn = document.getElementById("mt-jdict-close-btn");
  const jdictInput = document.getElementById("mt-jdict-input");
  const jdictSearchBtn = document.getElementById("mt-jdict-search-btn");
  const jdictBody = document.getElementById("mt-jdict-body");
  const jdictPlaceholder = jdictBody.innerHTML;
  const jdictTabs = document.querySelectorAll("#mt-jdict-tabs .mt-jdict-tab");

  // Japanese Symbols Panel DOM references
  const jsymModalBox = document.getElementById("mt-jsym-modal-box");
  const jsymHeader = document.getElementById("mt-jsym-header");
  const jsymCloseBtn = document.getElementById("mt-jsym-close-btn");
  const jsymEditBtn = document.getElementById("mt-jsym-edit-btn");

  // Meme Encyclopedia DOM references
  const mwikiModalBox = document.getElementById("mt-mwiki-modal-box");
  const mwikiHeader = document.getElementById("mt-mwiki-header");
  const mwikiCloseBtn = document.getElementById("mt-mwiki-close-btn");
  const mwikiInput = document.getElementById("mt-mwiki-input");
  const mwikiSearchBtn = document.getElementById("mt-mwiki-search-btn");
  const mwikiBody = document.getElementById("mt-mwiki-body");
  const mwikiPlaceholder = mwikiBody.innerHTML;
  const mwikiTabs = document.querySelectorAll("#mt-mwiki-tabs .mt-mwiki-tab");

  // --- Level-2 Theme Sub-capsule Manager ---
  const level2ThemeMenu = document.getElementById("mt-theme-level2-menu");

  function updateLevel2Checkmark(mode) {
    if (!level2ThemeMenu) return;
    const options = level2ThemeMenu.querySelectorAll(".mt-level2-capsule");
    options.forEach((opt) => {
      if (opt.getAttribute("data-theme-mode") === mode) {
        opt.classList.add("mt-selected");
      } else {
        opt.classList.remove("mt-selected");
      }
    });
  }

  function setSelectedThemeMode(mode) {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ "mt-theme-mode": mode }, () => {
        updateLevel2Checkmark(mode);
      });
    } else {
      updateLevel2Checkmark(mode);
    }
  }

  function positionLevel2Menu(themeL1Btn, level2Menu) {
    if (!themeL1Btn || !level2Menu) return;
    const btnRect = themeL1Btn.getBoundingClientRect();
    const GAP = 8;
    const btnCenterX = btnRect.left + btnRect.width / 2;
    const isRightHalf = btnCenterX > window.innerWidth / 2;

    level2Menu.classList.remove("mt-side-left", "mt-side-right");

    if (isRightHalf) {
      // Main capsule on right -> expand to LEFT
      level2Menu.style.right = (window.innerWidth - btnRect.left + GAP) + "px";
      level2Menu.style.left = "auto";
      level2Menu.classList.add("mt-side-left");
    } else {
      // Main capsule on left -> expand to RIGHT
      level2Menu.style.left = (btnRect.right + GAP) + "px";
      level2Menu.style.right = "auto";
      level2Menu.classList.add("mt-side-right");
    }

    // Vertically align Level 2 with themeL1Btn
    const l2Height = level2Menu.offsetHeight || 36;
    const topPos = btnRect.top + (btnRect.height - l2Height) / 2;
    level2Menu.style.top = Math.max(8, Math.min(topPos, window.innerHeight - l2Height - 8)) + "px";
    level2Menu.style.bottom = "auto";
  }

  function openThemeLevel2Menu(themeL1Btn, level2Menu) {
    positionLevel2Menu(themeL1Btn, level2Menu);
    void level2Menu.offsetHeight; // Force reflow
    level2Menu.classList.add("mt-open");
    if (themeL1Btn) themeL1Btn.classList.add("mt-active-l1");
  }

  function closeThemeLevel2Menu(level2Menu) {
    if (!level2Menu) return;
    level2Menu.classList.remove("mt-open");
    const themeL1Btn = document.getElementById("mt-action-theme");
    if (themeL1Btn) themeL1Btn.classList.remove("mt-active-l1");
  }

  function toggleThemeLevel2Menu(themeL1Btn, level2Menu) {
    if (!level2Menu) return;
    const isOpen = level2Menu.classList.contains("mt-open");
    if (isOpen) {
      closeThemeLevel2Menu(level2Menu);
    } else {
      openThemeLevel2Menu(themeL1Btn, level2Menu);
    }
  }

  // --- Sub-actions configuration (data-driven for easy future extension) ---
  const openStatsPanel = () => {
    positionModal(triggerBtn, modalBox);
    modalBox.classList.add("mt-active");
    loadAndRenderStats();
  };

  const openJdictPanel = () => {
    positionJdictModal(jdictModalBox);
    jdictModalBox.classList.add("mt-active");
    const selectedText = window.getSelection() ? window.getSelection().toString().trim() : "";
    if (jdictInput) {
      if (selectedText && selectedText.length < 50 && !jdictInput.value.trim()) {
        jdictInput.value = selectedText;
        doJdictSearch();
      }
      setTimeout(() => jdictInput.focus(), 100);
    }
  };

  const openMwikiPanel = () => {
    positionMwikiModal(mwikiModalBox);
    mwikiModalBox.classList.add("mt-active");
    const selectedText = window.getSelection() ? window.getSelection().toString().trim() : "";
    if (mwikiInput) {
      if (selectedText && selectedText.length < 50 && !mwikiInput.value.trim()) {
        mwikiInput.value = selectedText;
        doMwikiSearch();
      }
      setTimeout(() => mwikiInput.focus(), 100);
    }
  };

  const openJsymPanel = () => {
    positionJsymModal(jsymModalBox);
    jsymModalBox.classList.add("mt-active");
  };

  const SUB_ACTIONS = [
    {
      id: "mt-action-theme",
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>`,
      label: "切换主题",
      handler: (btn) => toggleThemeLevel2Menu(btn, level2ThemeMenu),
    },
    {
      id: "mt-action-jdict",
      // Book icon — dictionary / reference
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
      label: "日语辞書",
      handler: openJdictPanel,
    },
    {
      id: "mt-action-mwiki",
      // Sparkles / Star icon — Meme Encyclopedia
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
      label: "梗百科",
      handler: openMwikiPanel,
    },
    {
      id: "mt-action-jsym",
      // 3×3 dot-grid icon — symbol palette
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>`,
      label: "日文符号",
      handler: openJsymPanel,
    },
    {
      id: "mt-action-stats",
      // Bar-chart icon — project stats
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
      label: "当前项目统计",
      handler: openStatsPanel,
    },
  ];

  // Build sub-capsule buttons from SUB_ACTIONS
  SUB_ACTIONS.forEach((action) => {
    const btn = document.createElement("button");
    btn.className = "mt-sub-capsule";
    btn.id = action.id;
    btn.innerHTML = `<span class="mt-sub-capsule-icon">${action.icon}</span><span class="mt-sub-capsule-label">${action.label}</span>`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      // For Level 1 theme button, keep subMenu open so Level 2 can be displayed side-by-side
      if (action.id !== "mt-action-theme") {
        closeSubMenu(triggerBtn, subMenu);
      }
      action.handler(btn);
    });
    subMenu.appendChild(btn);
  });

  // Bind click listeners on Level 2 option pills
  if (level2ThemeMenu) {
    const opts = level2ThemeMenu.querySelectorAll(".mt-level2-capsule");
    opts.forEach((opt) => {
      opt.addEventListener("click", (e) => {
        e.stopPropagation();
        const mode = opt.getAttribute("data-theme-mode") || "system";
        setSelectedThemeMode(mode);
      });
    });
  }

  // Initialize active checkmark state from storage
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(["mt-theme-mode"], (res) => {
      const mode = res["mt-theme-mode"] || "system";
      updateLevel2Checkmark(mode);
    });

    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes["mt-theme-mode"]) {
          const newMode = changes["mt-theme-mode"].newValue || "system";
          updateLevel2Checkmark(newMode);
        }
      });
    }
  } else {
    updateLevel2Checkmark("system");
  }

  // Bind Japanese Dictionary Event Listeners
  if (jdictCloseBtn) {
    jdictCloseBtn.addEventListener("click", () => {
      jdictModalBox.classList.remove("mt-active");
    });
  }

  if (jdictSearchBtn) {
    jdictSearchBtn.addEventListener("click", doJdictSearch);
  }

  if (jdictInput) {
    jdictInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        doJdictSearch();
      }
    });
  }

  if (jdictTabs) {
    jdictTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        if (tab.classList.contains("mt-active")) return;
        jdictTabs.forEach((t) => t.classList.remove("mt-active"));
        tab.classList.add("mt-active");
        if (jdictInput && jdictInput.value.trim()) {
          doJdictSearch();
        } else {
          // Nothing to look up: drop the previous source's result and any pending lookup
          latestJdictLookup++;
          jdictBody.innerHTML = jdictPlaceholder;
        }
      });
    });
  }

  // Bind Japanese Symbols Panel Event Listeners
  if (jsymCloseBtn) {
    jsymCloseBtn.addEventListener("click", () => {
      jsymModalBox.classList.remove("mt-active");
      // Leaving the panel must also leave edit mode and cancel any in-flight
      // recording, otherwise the global keydown handler would keep capturing keys.
      if (JSYM_EDIT_STATE.active) closeJsymEditor();
    });
  }

  // Toggle the customize-shortcuts editor inside the panel
  if (jsymEditBtn) {
    jsymEditBtn.addEventListener("click", () => {
      if (JSYM_EDIT_STATE.active) {
        closeJsymEditor();
        return;
      }
      JSYM_EDIT_STATE.active = true;
      JSYM_EDIT_STATE.draft = normalizeJsymShortcuts(jsymShortcuts);
      renderJsymPanelContent();
    });
  }

  // Build symbol buttons dynamically from the symbol list
  const jsymBody = document.getElementById("mt-jsym-body");
  if (jsymBody) {
    buildJsymSymbolGrid(jsymBody);
  }


  // Bind Meme Encyclopedia Event Listeners
  if (mwikiCloseBtn) {
    mwikiCloseBtn.addEventListener("click", () => {
      mwikiModalBox.classList.remove("mt-active");
    });
  }

  if (mwikiSearchBtn) {
    mwikiSearchBtn.addEventListener("click", doMwikiSearch);
  }

  if (mwikiInput) {
    mwikiInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        doMwikiSearch();
      }
    });
  }

  if (mwikiTabs) {
    mwikiTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        if (tab.classList.contains("mt-active")) return;
        mwikiTabs.forEach((t) => t.classList.remove("mt-active"));
        tab.classList.add("mt-active");
        if (mwikiInput && mwikiInput.value.trim()) {
          doMwikiSearch();
        } else {
          // Nothing to look up: drop the previous source's result and any pending lookup
          latestMwikiLookup++;
          mwikiBody.innerHTML = mwikiPlaceholder;
        }
      });
    });
  }

  // --- Position Initialization ---
  triggerBtn.style.left = (window.innerWidth - 200) + 'px';
  triggerBtn.style.top = (window.innerHeight - 60) + 'px';
  chrome.storage.local.get('mt-widget-pos', (data) => {
    requestAnimationFrame(() => {
      const btnW = triggerBtn.offsetWidth || 150;
      const btnH = triggerBtn.offsetHeight || 44;
      if (data && data['mt-widget-pos']) {
        const pos = data['mt-widget-pos'];
        triggerBtn.style.left = Math.max(0, Math.min(pos.left, window.innerWidth - btnW)) + 'px';
        triggerBtn.style.top = Math.max(0, Math.min(pos.top, window.innerHeight - btnH)) + 'px';
      } else {
        triggerBtn.style.left = (window.innerWidth - btnW - 24) + 'px';
        triggerBtn.style.top = (window.innerHeight - btnH - 24) + 'px';
      }
    });
  });

  // --- Drag Behaviors ---
  const drag = initDragBehavior(triggerBtn, subMenu, modalBox);
  initJdictDragBehavior(jdictModalBox, jdictHeader);
  initJsymDragBehavior(jsymModalBox, jsymHeader);
  initMwikiDragBehavior(mwikiModalBox, mwikiHeader);

  // --- Main capsule click: toggle sub-capsule menu ---
  triggerBtn.addEventListener("click", () => {
    if (drag.wasDragging()) return;
    const isOpen = subMenu.classList.contains("mt-open");
    // Always close stats modal when toggling the menu
    modalBox.classList.remove("mt-active");
    if (isOpen) {
      closeSubMenu(triggerBtn, subMenu);
    } else {
      openSubMenu(triggerBtn, subMenu);
    }
  });

  // --- Close sub-menu and stats modal when clicking outside (keep dictionary window open) ---
  document.addEventListener("click", (e) => {
    const isInsideWidget = triggerBtn.contains(e.target) ||
      subMenu.contains(e.target) ||
      (level2ThemeMenu && level2ThemeMenu.contains(e.target)) ||
      (modalBox && modalBox.contains(e.target)) ||
      (jdictModalBox && jdictModalBox.contains(e.target)) ||
      (jsymModalBox && jsymModalBox.contains(e.target));
    console.log(`[Test Log] [Ext Click] Target: <${e.target.tagName} class="${e.target.className}">, isInsideWidget: ${isInsideWidget}`);
    if (!isInsideWidget) {
      closeSubMenu(triggerBtn, subMenu);
      if (modalBox && modalBox.classList.contains("mt-active")) modalBox.classList.remove("mt-active");
    }
  }, true);

  // --- Stats modal controls ---
  closeBtn.addEventListener("click", () => {
    modalBox.classList.remove("mt-active");
  });

  refreshBtn.addEventListener("click", () => {
    refreshBtn.innerHTML = `
      <svg class="mt-sf-icon" style="animation: sf-spin 1s infinite linear;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
        <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
        <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
      </svg>
      刷新中
    `;
    loadAndRenderStats();
    setTimeout(() => {
      refreshBtn.innerHTML = `
        <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
          <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
        </svg>
        刷新
      `;
    }, 600);
  });

  copyBtn.addEventListener("click", () => {
    if (copyBtn.disabled || !window.__mt_current_project_stats) return;
    safeSendMessage({ type: "GET_CACHED_STATS" }, (res) => {
      const userProfile = res ? res.userProfile : null;
      const text = generateSingleProjectReportText(window.__mt_current_project_stats, userProfile);
      if (!text) return;
      navigator.clipboard.writeText(text).then(() => {
        const orig = copyBtn.innerHTML;
        copyBtn.innerHTML = `
          <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          已复制！
        `;
        setTimeout(() => { copyBtn.innerHTML = orig; }, 2000);
      });
    });
  });

  const syncFeishuBtn = document.getElementById("mt-sync-feishu-btn");
  if (syncFeishuBtn) {
    syncFeishuBtn.addEventListener("click", () => {
      if (syncFeishuBtn.disabled) return;
      const projectId = extractCurrentProjectId();
      if (!projectId) return;

      const origHTML = syncFeishuBtn.innerHTML;
      syncFeishuBtn.disabled = true;
      syncFeishuBtn.innerHTML = `
        <svg class="mt-sf-icon" style="animation: sf-spin 1s infinite linear;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
          <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
        </svg>
        同步中
      `;

      safeSendMessage({ type: "SYNC_PROJECT_TO_FEISHU", projectId }, (res) => {
        syncFeishuBtn.disabled = false;
        if (res && res.success) {
          syncFeishuBtn.innerHTML = `
            <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            ${res.skipped ? "已跳过" : "已同步"}
          `;
        } else {
          const errMsg = res ? (res.error || "同步失败") : "同步超时";
          syncFeishuBtn.innerHTML = `
            <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="15" y1="9" x2="9" y2="15"></line>
              <line x1="9" y1="9" x2="15" y2="15"></line>
            </svg>
            ${escapeHtml(errMsg.length > 5 ? "同步失败" : errMsg)}
          `;
          alert("同步到飞书失败: " + errMsg);
        }
        setTimeout(() => {
          syncFeishuBtn.innerHTML = origHTML;
        }, 2200);
      });
    });
  }
}



/**
 * Handles drag-and-drop for the floating trigger button via Pointer Events.
 * Accepts subMenu to close it when a drag starts.
 * Uses a 5 px movement threshold to distinguish drag from click.
 * Persists the final position to chrome.storage.local on pointerup.
 * Returns { wasDragging() } so callers can suppress accidental click events.
 */
function initDragBehavior(triggerBtn, subMenu, modalBox) {
  const DRAG_THRESHOLD = 5;
  let startX, startY, startLeft, startTop;
  let isPointerDown = false; // true only between pointerdown → pointerup
  let isDragging = false;
  let dragJustHappened = false;

  triggerBtn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    startX = e.clientX;
    startY = e.clientY;
    startLeft = parseFloat(triggerBtn.style.left) || 0;
    startTop = parseFloat(triggerBtn.style.top) || 0;
    isPointerDown = true;
    isDragging = false;
    dragJustHappened = false;
    triggerBtn.setPointerCapture(e.pointerId);
  });

  triggerBtn.addEventListener('pointermove', (e) => {
    // Guard: only process when the pointer was explicitly pressed down on this element
    if (!isPointerDown || !triggerBtn.hasPointerCapture(e.pointerId)) return;

    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!isDragging) {
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        isDragging = true;
        dragJustHappened = true;
        triggerBtn.classList.add('mt-dragging');
        closeSubMenu(triggerBtn, subMenu);    // close menu on drag start
        modalBox.classList.remove('mt-active'); // close stats modal on drag start
      }
      return;
    }

    const btnW = triggerBtn.offsetWidth;
    const btnH = triggerBtn.offsetHeight;
    const newLeft = Math.max(0, Math.min(startLeft + dx, window.innerWidth - btnW));
    const newTop = Math.max(0, Math.min(startTop + dy, window.innerHeight - btnH));
    triggerBtn.style.left = newLeft + 'px';
    triggerBtn.style.top = newTop + 'px';
  });

  const onRelease = () => {
    if (isDragging) {
      const left = parseFloat(triggerBtn.style.left);
      const top = parseFloat(triggerBtn.style.top);
      savePosition("mt-widget-pos", { left, top });
    }
    triggerBtn.classList.remove('mt-dragging');
    isPointerDown = false;
    isDragging = false;
  };

  triggerBtn.addEventListener('pointerup', onRelease);
  triggerBtn.addEventListener('pointercancel', onRelease); // handles Escape / focus-loss

  // Clamp button within viewport on window resize
  window.addEventListener('resize', () => {
    const btnW = triggerBtn.offsetWidth;
    const btnH = triggerBtn.offsetHeight;
    const curLeft = parseFloat(triggerBtn.style.left) || 0;
    const curTop = parseFloat(triggerBtn.style.top) || 0;
    const cl = Math.max(0, Math.min(curLeft, window.innerWidth - btnW));
    const ct = Math.max(0, Math.min(curTop, window.innerHeight - btnH));
    if (cl !== curLeft) triggerBtn.style.left = cl + 'px';
    if (ct !== curTop) triggerBtn.style.top = ct + 'px';
  });

  return {
    wasDragging() {
      if (dragJustHappened) {
        dragJustHappened = false;
        return true;
      }
      return false;
    }
  };
}

/**
 * Dynamically positions the stat modal relative to the trigger button.
 *
 * Horizontal rule:
 *   Button in RIGHT half of screen → right-align modal (extends leftward, always visible)
 *   Button in LEFT  half of screen → left-align  modal (extends rightward, always visible)
 *
 * Vertical rule:
 *   Prefer above the button; fall back to below if insufficient space above.
 *
 * Also sets transform-origin so the open/close animation radiates from the correct corner.
 */
function positionModal(triggerBtn, modalBox) {
  const btnRect = triggerBtn.getBoundingClientRect();
  const GAP = 8;

  // Horizontal alignment
  const btnCenterX = btnRect.left + btnRect.width / 2;
  const isRightHalf = btnCenterX > window.innerWidth / 2;

  if (isRightHalf) {
    modalBox.style.left = 'auto';
    modalBox.style.right = (window.innerWidth - btnRect.right) + 'px';
  } else {
    modalBox.style.right = 'auto';
    modalBox.style.left = btnRect.left + 'px';
  }

  // Vertical alignment
  const modalEstH = Math.min(520, window.innerHeight - 48);
  const spaceAbove = btnRect.top;
  const originX = isRightHalf ? 'right' : 'left';

  if (spaceAbove >= modalEstH + GAP) {
    // Enough room above → place above
    modalBox.style.bottom = (window.innerHeight - btnRect.top + GAP) + 'px';
    modalBox.style.top = 'auto';
    modalBox.style.transformOrigin = `${originX} bottom`;
  } else {
    // Fall back to below
    modalBox.style.top = (btnRect.bottom + GAP) + 'px';
    modalBox.style.bottom = 'auto';
    modalBox.style.transformOrigin = `${originX} top`;
  }
}

/**
 * Opens the sub-capsule menu.
 * Sets the expansion direction class, positions it, then adds mt-open to
 * trigger the CSS spring + stagger animation.
 * A forced reflow between positioning and adding mt-open ensures the initial
 * transform is applied before the transition begins.
 */
function openSubMenu(triggerBtn, subMenu) {
  const direction = getSubMenuDirection(triggerBtn);

  // Apply direction class first (sets the initial transform offset)
  subMenu.classList.remove('mt-direction-up', 'mt-direction-down');
  subMenu.classList.add(`mt-direction-${direction}`);

  positionSubMenu(triggerBtn, subMenu, direction);

  // Force reflow so the browser registers the initial transform before transition
  void subMenu.offsetHeight;

  subMenu.classList.add('mt-open');
  triggerBtn.classList.add('mt-menu-open');

  const btnText = document.getElementById('mt-floating-btn-text');
  if (btnText) btnText.textContent = '关闭';
}

/**
 * Closes the sub-capsule menu and restores the main capsule label.
 */
function closeSubMenu(triggerBtn, subMenu) {
  const btn = triggerBtn || document.getElementById('mt-floating-trigger-btn');
  const menu = subMenu || document.getElementById('mt-sub-menu');

  if (menu) menu.classList.remove('mt-open');
  if (btn) btn.classList.remove('mt-menu-open');

  const level2ThemeMenu = document.getElementById('mt-theme-level2-menu');
  if (level2ThemeMenu) {
    level2ThemeMenu.classList.remove("mt-open");
    const themeL1Btn = document.getElementById("mt-action-theme");
    if (themeL1Btn) themeL1Btn.classList.remove("mt-active-l1");
  }

  const btnText = document.getElementById('mt-floating-btn-text');
  if (btnText) btnText.textContent = '种植园尨译助手';
}

/**
 * Determines whether the sub-menu should expand upward or downward based on
 * the vertical center of the main capsule relative to the viewport.
 * @returns {'up' | 'down'}
 */
function getSubMenuDirection(triggerBtn) {
  const btnRect = triggerBtn.getBoundingClientRect();
  const btnCenterY = btnRect.top + btnRect.height / 2;
  return btnCenterY > window.innerHeight / 2 ? 'up' : 'down';
}

/**
 * Positions the sub-menu container (fixed) relative to the trigger button.
 *
 * Vertical: places above or below the trigger with an 8 px gap.
 * Horizontal: mirrors positionModal logic (right-aligned if button is in
 *   right half of screen, left-aligned otherwise), clamped 2 px from edges.
 *
 * @param {'up'|'down'} direction
 */
function positionSubMenu(triggerBtn, subMenu, direction) {
  const btnRect = triggerBtn.getBoundingClientRect();
  const GAP = 8;
  const EDGE = 2;

  // Vertical
  if (direction === 'up') {
    subMenu.style.bottom = (window.innerHeight - btnRect.top + GAP) + 'px';
    subMenu.style.top = 'auto';
  } else {
    subMenu.style.top = (btnRect.bottom + GAP) + 'px';
    subMenu.style.bottom = 'auto';
  }

  // Horizontal (same anchor logic as positionModal)
  const btnCenterX = btnRect.left + btnRect.width / 2;
  const isRightHalf = btnCenterX > window.innerWidth / 2;

  if (isRightHalf) {
    const rightDist = window.innerWidth - btnRect.right;
    subMenu.style.right = Math.max(EDGE, rightDist) + 'px';
    subMenu.style.left = 'auto';
  } else {
    subMenu.style.left = Math.max(EDGE, btnRect.left) + 'px';
    subMenu.style.right = 'auto';
  }
}

function extractCurrentProjectId() {
  const href = window.location.href || "";
  const pathname = window.location.pathname || "";
  const match = (href + " " + pathname).match(/(?:projects|workspace|editor)\/([a-fA-F0-9]{24})/);
  if (match && match[1]) {
    return match[1];
  }
  return null;
}

function loadAndRenderStats() {
  const currentProjectId = extractCurrentProjectId();
  const body = document.getElementById("mt-modal-body-content");

  if (body) {
    body.innerHTML = `
      <div style="text-align:center; padding: 28px 0; color:var(--mt-text-sub); font-size: 13px;">
        <svg class="mt-sf-icon" style="animation: sf-spin 1s infinite linear; width: 22px; height: 22px; margin-bottom: 8px; color: var(--mt-sf-blue);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
          <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
        </svg>
        <div>正在获取当前项目统计...</div>
      </div>
    `;
  }

  if (!currentProjectId) {
    renderNoActiveProjectState();
    return;
  }

  safeSendMessage({ type: "FETCH_SINGLE_PROJECT", projectId: currentProjectId }, (res) => {
    if (res && res.success && res.projectStats) {
      renderSingleProjectStatsInModal(res.projectStats, res.userProfile);
    } else if (res && res.needLogin) {
      renderNoActiveProjectState(res.error);
    } else {
      // Fallback: search cached user projects
      safeSendMessage({ type: "GET_CACHED_STATS" }, (cacheRes) => {
        if (cacheRes && cacheRes.stats && cacheRes.stats.projectList) {
          const match = cacheRes.stats.projectList.find(p => String(p.id) === String(currentProjectId));
          if (match) {
            renderSingleProjectStatsInModal(match, cacheRes.userProfile);
            return;
          }
        }
        renderNoActiveProjectState("无法获取当前项目的统计数据");
      });
    }
  });
}

function renderSingleProjectStatsInModal(projStats, userProfile) {
  const body = document.getElementById("mt-modal-body-content");
  const titleText = document.getElementById("mt-modal-title-text");
  const copyBtn = document.getElementById("mt-copy-report-btn");
  const syncFeishuBtn = document.getElementById("mt-sync-feishu-btn");
  if (!body) return;

  window.__mt_current_project_stats = projStats;

  if (copyBtn) {
    copyBtn.disabled = false;
    copyBtn.style.opacity = "1";
    copyBtn.style.cursor = "pointer";
  }
  if (syncFeishuBtn) {
    syncFeishuBtn.disabled = false;
    syncFeishuBtn.style.opacity = "1";
    syncFeishuBtn.style.cursor = "pointer";
  }

  if (titleText) {
    titleText.innerHTML = `
      <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
      </svg>
      当前项目统计
    `;
  }

  const isPlantation = projStats.isPlantation;
  const statusTag = projStats.isFinished
    ? `<span class="mt-p-tag mt-p-tag-finished">🏁 已完成</span>`
    : `<span class="mt-p-tag mt-p-tag-active">🟢 进行中</span>`;
  const plantationTag = isPlantation ? `<span class="mt-p-tag mt-p-tag-plantation">🌱 种植园</span>` : '';

  body.innerHTML = `
    <div class="mt-single-proj-header">
      <div class="mt-single-proj-title" title="${escapeHtml(projStats.fullTitle)}">${escapeHtml(projStats.fullTitle)}</div>
      <div class="mt-single-proj-tags">
        ${plantationTag}
        ${statusTag}
        <span class="mt-p-tag mt-p-tag-role">👤 ${escapeHtml(projStats.role || "成员")}</span>
      </div>
    </div>

    <div class="mt-stats-grid mt-single-grid">
      <div class="mt-stat-card">
        <span class="mt-stat-label">总句数</span>
        <span class="mt-stat-value">${projStats.sourceCount || 0}</span>
      </div>
      <div class="mt-stat-card">
        <span class="mt-stat-label">已翻译</span>
        <span class="mt-stat-value" style="color: var(--mt-sf-blue);">${projStats.translatedCount || 0}</span>
      </div>
      <div class="mt-stat-card">
        <span class="mt-stat-label">已校对</span>
        <span class="mt-stat-value" style="color: var(--mt-sf-green);">${projStats.checkedCount || 0}</span>
      </div>
    </div>

    <div class="mt-progress-wrapper">
      <div class="mt-progress-header">
        <span>翻译完成度 (${projStats.translatedCount || 0}/${projStats.sourceCount || 0})</span>
        <span>${projStats.translationProgress || 0}%</span>
      </div>
      <div class="mt-progress-bar-bg">
        <div class="mt-progress-bar-fill" style="width: ${projStats.translationProgress || 0}%;"></div>
      </div>
    </div>

    <div class="mt-progress-wrapper">
      <div class="mt-progress-header">
        <span>校对完成度 (${projStats.checkedCount || 0}/${projStats.sourceCount || 0})</span>
        <span>${projStats.proofreadProgress || 0}%</span>
      </div>
      <div class="mt-progress-bar-bg">
        <div class="mt-progress-bar-fill mt-progress-bar-proofread" style="width: ${projStats.proofreadProgress || 0}%;"></div>
      </div>
    </div>
  `;
}

function renderNoActiveProjectState(customMsg = "当前没有正在工作的项目") {
  const body = document.getElementById("mt-modal-body-content");
  const titleText = document.getElementById("mt-modal-title-text");
  const copyBtn = document.getElementById("mt-copy-report-btn");
  const syncFeishuBtn = document.getElementById("mt-sync-feishu-btn");
  if (!body) return;

  window.__mt_current_project_stats = null;

  if (copyBtn) {
    copyBtn.disabled = true;
    copyBtn.style.opacity = "0.5";
    copyBtn.style.cursor = "not-allowed";
  }
  if (syncFeishuBtn) {
    syncFeishuBtn.disabled = true;
    syncFeishuBtn.style.opacity = "0.5";
    syncFeishuBtn.style.cursor = "not-allowed";
  }

  if (titleText) {
    titleText.innerHTML = `
      <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
      </svg>
      当前项目统计
    `;
  }

  body.innerHTML = `
    <div class="mt-empty-state">
      <div class="mt-empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="42" height="42" style="opacity: 0.6; color: var(--mt-text-sub);">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
          <line x1="9" y1="14" x2="15" y2="14"></line>
        </svg>
      </div>
      <div class="mt-empty-title">${escapeHtml(customMsg)}</div>
      <div class="mt-empty-sub">请在 Moetran 中进入具体的项目页面后再次打开统计</div>
      <a href="https://moetran.com/dashboard/projects" class="mt-empty-btn">
        <svg class="mt-sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
          <polyline points="15 3 21 3 21 9"></polyline>
          <line x1="10" y1="14" x2="21" y2="3"></line>
        </svg>
        前往项目列表
      </a>
    </div>
  `;
}

function generateSingleProjectReportText(projStats, userProfile) {
  if (!projStats) return "";
  const nameStr = userProfile && userProfile.name ? ` (${userProfile.name})` : "";
  const statusStr = projStats.isFinished ? "🏁 已完成" : "🟢 进行中";

  return `【🌱 种植园汉化组 - 当前项目简报${nameStr}】\n` +
    `------------------------------\n` +
    `📌 项目全称：${projStats.fullTitle}\n` +
    `🏷️ 项目状态：${statusStr}${projStats.isPlantation ? ' | 🌱 种植园项目' : ''}\n` +
    `📊 句子总数：${projStats.sourceCount} 句\n` +
    `📝 翻译进度：${projStats.translatedCount} / ${projStats.sourceCount} (${projStats.translationProgress}%)\n` +
    `🔍 校对进度：${projStats.checkedCount} / ${projStats.sourceCount} (${projStats.proofreadProgress}%)\n` +
    `------------------------------\n` +
    `发送自：种植园尨译助手 🚀`;
}


// --- Japanese Dictionary (Weblio) Window Functions ---
function positionJdictModal(modalBox) {
  if (!modalBox) return;
  chrome.storage.local.get("mt-jdict-pos", (data) => {
    requestAnimationFrame(() => {
      const boxW = modalBox.offsetWidth || 440;
      const boxH = modalBox.offsetHeight || 520;
      if (data && data["mt-jdict-pos"]) {
        const pos = data["mt-jdict-pos"];
        const left = Math.max(0, Math.min(pos.left, window.innerWidth - boxW));
        const top = Math.max(0, Math.min(pos.top, window.innerHeight - boxH));
        modalBox.style.left = left + "px";
        modalBox.style.top = top + "px";
      } else {
        modalBox.style.left = Math.max(0, (window.innerWidth - boxW) / 2) + "px";
        modalBox.style.top = Math.max(0, (window.innerHeight - boxH) / 2) + "px";
      }
      modalBox.style.right = "auto";
      modalBox.style.bottom = "auto";
    });
  });
}

function initJdictDragBehavior(modalBox, headerElem) {
  if (!modalBox || !headerElem) return;
  const DRAG_THRESHOLD = 5;
  let startX, startY, startLeft, startTop;
  let isPointerDown = false;
  let isDragging = false;

  headerElem.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#mt-jdict-close-btn")) return;
    if (e.button !== 0) return;

    const rect = modalBox.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;

    modalBox.style.left = startLeft + "px";
    modalBox.style.top = startTop + "px";
    modalBox.style.right = "auto";
    modalBox.style.bottom = "auto";

    isPointerDown = true;
    isDragging = false;
    headerElem.setPointerCapture(e.pointerId);
  });

  headerElem.addEventListener("pointermove", (e) => {
    if (!isPointerDown || !headerElem.hasPointerCapture(e.pointerId)) return;

    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!isDragging) {
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        isDragging = true;
        modalBox.classList.add("mt-dragging");
      }
      return;
    }

    const boxW = modalBox.offsetWidth;
    const boxH = modalBox.offsetHeight;
    const newLeft = Math.max(0, Math.min(startLeft + dx, window.innerWidth - boxW));
    const newTop = Math.max(0, Math.min(startTop + dy, window.innerHeight - boxH));

    modalBox.style.left = newLeft + "px";
    modalBox.style.top = newTop + "px";
  });

  const onRelease = () => {
    if (isDragging) {
      const left = parseFloat(modalBox.style.left);
      const top = parseFloat(modalBox.style.top);
      if (!isNaN(left) && !isNaN(top)) {
        savePosition("mt-jdict-pos", { left, top });
      }
    }
    modalBox.classList.remove("mt-dragging");
    isPointerDown = false;
    isDragging = false;
  };

  headerElem.addEventListener("pointerup", onRelease);
  headerElem.addEventListener("pointercancel", onRelease);

  window.addEventListener("resize", () => {
    if (!modalBox.classList.contains("mt-active")) return;
    const boxW = modalBox.offsetWidth;
    const boxH = modalBox.offsetHeight;
    const curLeft = parseFloat(modalBox.style.left) || (window.innerWidth - boxW) / 2;
    const curTop = parseFloat(modalBox.style.top) || (window.innerHeight - boxH) / 2;
    const cl = Math.max(0, Math.min(curLeft, window.innerWidth - boxW));
    const ct = Math.max(0, Math.min(curTop, window.innerHeight - boxH));
    modalBox.style.left = cl + "px";
    modalBox.style.top = ct + "px";
  });
}

// --- Japanese Symbols Panel Window Functions ---

/**
 * Positions the Japanese Symbols panel relative to viewport center on first open,
 * or restores the persisted position from chrome.storage.local (key: mt-jsym-pos).
 */
function positionJsymModal(modalBox) {
  if (!modalBox) return;
  chrome.storage.local.get("mt-jsym-pos", (data) => {
    requestAnimationFrame(() => {
      const boxW = modalBox.offsetWidth || 320;
      const boxH = modalBox.offsetHeight || 280;
      if (data && data["mt-jsym-pos"]) {
        const pos = data["mt-jsym-pos"];
        const left = Math.max(0, Math.min(pos.left, window.innerWidth - boxW));
        const top = Math.max(0, Math.min(pos.top, window.innerHeight - boxH));
        modalBox.style.left = left + "px";
        modalBox.style.top = top + "px";
      } else {
        modalBox.style.left = Math.max(0, (window.innerWidth - boxW) / 2) + "px";
        modalBox.style.top = Math.max(0, (window.innerHeight - boxH) / 2) + "px";
      }
      modalBox.style.right = "auto";
      modalBox.style.bottom = "auto";
    });
  });
}

/**
 * Initializes drag behavior for the Japanese Symbols panel via Pointer Events.
 * Persists the final position to chrome.storage.local on pointerup.
 */
function initJsymDragBehavior(modalBox, headerElem) {
  if (!modalBox || !headerElem) return;
  const DRAG_THRESHOLD = 5;
  let startX, startY, startLeft, startTop;
  let isPointerDown = false;
  let isDragging = false;

  headerElem.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#mt-jsym-close-btn, #mt-jsym-edit-btn")) return;
    if (e.button !== 0) return;

    const rect = modalBox.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;

    modalBox.style.left = startLeft + "px";
    modalBox.style.top = startTop + "px";
    modalBox.style.right = "auto";
    modalBox.style.bottom = "auto";

    isPointerDown = true;
    isDragging = false;
    headerElem.setPointerCapture(e.pointerId);
  });

  headerElem.addEventListener("pointermove", (e) => {
    if (!isPointerDown || !headerElem.hasPointerCapture(e.pointerId)) return;

    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!isDragging) {
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        isDragging = true;
        modalBox.classList.add("mt-dragging");
      }
      return;
    }

    const boxW = modalBox.offsetWidth;
    const boxH = modalBox.offsetHeight;
    const newLeft = Math.max(0, Math.min(startLeft + dx, window.innerWidth - boxW));
    const newTop = Math.max(0, Math.min(startTop + dy, window.innerHeight - boxH));

    modalBox.style.left = newLeft + "px";
    modalBox.style.top = newTop + "px";
  });

  const onRelease = () => {
    if (isDragging) {
      const left = parseFloat(modalBox.style.left);
      const top = parseFloat(modalBox.style.top);
      if (!isNaN(left) && !isNaN(top)) {
        savePosition("mt-jsym-pos", { left, top });
      }
    }
    modalBox.classList.remove("mt-dragging");
    isPointerDown = false;
    isDragging = false;
  };

  headerElem.addEventListener("pointerup", onRelease);
  headerElem.addEventListener("pointercancel", onRelease);

  window.addEventListener("resize", () => {
    if (!modalBox.classList.contains("mt-active")) return;
    const boxW = modalBox.offsetWidth;
    const boxH = modalBox.offsetHeight;
    const curLeft = parseFloat(modalBox.style.left) || (window.innerWidth - boxW) / 2;
    const curTop = parseFloat(modalBox.style.top) || (window.innerHeight - boxH) / 2;
    const cl = Math.max(0, Math.min(curLeft, window.innerWidth - boxW));
    const ct = Math.max(0, Math.min(curTop, window.innerHeight - boxH));
    modalBox.style.left = cl + "px";
    modalBox.style.top = ct + "px";
  });
}

// --- Meme Encyclopedia Window Functions ---
function positionMwikiModal(modalBox) {
  if (!modalBox) return;
  chrome.storage.local.get("mt-mwiki-pos", (data) => {
    requestAnimationFrame(() => {
      const boxW = modalBox.offsetWidth || 440;
      const boxH = modalBox.offsetHeight || 520;
      if (data && data["mt-mwiki-pos"]) {
        const pos = data["mt-mwiki-pos"];
        const left = Math.max(0, Math.min(pos.left, window.innerWidth - boxW));
        const top = Math.max(0, Math.min(pos.top, window.innerHeight - boxH));
        modalBox.style.left = left + "px";
        modalBox.style.top = top + "px";
      } else {
        modalBox.style.left = Math.max(0, (window.innerWidth - boxW) / 2) + "px";
        modalBox.style.top = Math.max(0, (window.innerHeight - boxH) / 2) + "px";
      }
      modalBox.style.right = "auto";
      modalBox.style.bottom = "auto";
    });
  });
}

function initMwikiDragBehavior(modalBox, headerElem) {
  if (!modalBox || !headerElem) return;
  const DRAG_THRESHOLD = 5;
  let startX, startY, startLeft, startTop;
  let isPointerDown = false;
  let isDragging = false;

  headerElem.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#mt-mwiki-close-btn")) return;
    if (e.button !== 0) return;

    const rect = modalBox.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;

    modalBox.style.left = startLeft + "px";
    modalBox.style.top = startTop + "px";
    modalBox.style.right = "auto";
    modalBox.style.bottom = "auto";

    isPointerDown = true;
    isDragging = false;
    headerElem.setPointerCapture(e.pointerId);
  });

  headerElem.addEventListener("pointermove", (e) => {
    if (!isPointerDown || !headerElem.hasPointerCapture(e.pointerId)) return;

    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!isDragging) {
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        isDragging = true;
        modalBox.classList.add("mt-dragging");
      }
      return;
    }

    const boxW = modalBox.offsetWidth;
    const boxH = modalBox.offsetHeight;
    const newLeft = Math.max(0, Math.min(startLeft + dx, window.innerWidth - boxW));
    const newTop = Math.max(0, Math.min(startTop + dy, window.innerHeight - boxH));

    modalBox.style.left = newLeft + "px";
    modalBox.style.top = newTop + "px";
  });

  const onRelease = () => {
    if (isDragging) {
      const left = parseFloat(modalBox.style.left);
      const top = parseFloat(modalBox.style.top);
      if (!isNaN(left) && !isNaN(top)) {
        savePosition("mt-mwiki-pos", { left, top });
      }
    }
    modalBox.classList.remove("mt-dragging");
    isPointerDown = false;
    isDragging = false;
  };

  headerElem.addEventListener("pointerup", onRelease);
  headerElem.addEventListener("pointercancel", onRelease);

  window.addEventListener("resize", () => {
    if (!modalBox.classList.contains("mt-active")) return;
    const boxW = modalBox.offsetWidth;
    const boxH = modalBox.offsetHeight;
    const curLeft = parseFloat(modalBox.style.left) || (window.innerWidth - boxW) / 2;
    const curTop = parseFloat(modalBox.style.top) || (window.innerHeight - boxH) / 2;
    const cl = Math.max(0, Math.min(curLeft, window.innerWidth - boxW));
    const ct = Math.max(0, Math.min(curTop, window.innerHeight - boxH));
    modalBox.style.left = cl + "px";
    modalBox.style.top = ct + "px";
  });
}

function isEditableTarget(el) {
  return !!(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable));
}

/**
 * Inserts a symbol at the current cursor position of the focused input element.
 * Handles both standard <input>/<textarea> and contentEditable (e.g. rich text editors).
 * Shows a hint in the symbols panel if no text input is currently focused.
 */
function insertSymbol(sym) {
  const el = document.activeElement;
  if (!isEditableTarget(el)) {
    showJsymHint("请先点击翻译输入框，再点击符号");
    return;
  }

  // execCommand keeps the browser's undo history and fires a native input event
  const inserted = document.execCommand("insertText", false, sym);
  if (el.isContentEditable) return;

  if (!inserted) {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, start) + sym + el.value.slice(end);
    el.selectionStart = el.selectionEnd = start + sym.length;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Shows a brief warning hint inside the Japanese Symbols panel header area.
 * Automatically hides after 2.2 seconds.
 */
function showJsymHint(msg) {
  const hintEl = document.getElementById("mt-jsym-hint");
  if (!hintEl) return;
  hintEl.textContent = msg;
  hintEl.classList.add("mt-jsym-hint-visible");
  clearTimeout(hintEl._hideTimer);
  hintEl._hideTimer = setTimeout(() => {
    hintEl.classList.remove("mt-jsym-hint-visible");
  }, 2200);
}

// --- Japanese Symbols Panel: Customizable Shortcuts ---
// Five slots, each binding a key combination to one symbol from JSYM_LIST.
// Combos are matched by e.code (layout-independent) plus modifier flags.

const JSYM_DEFAULT_SHORTCUTS = [
  { symbol: '♥', alt: true, shift: true, ctrl: false, meta: false, code: 'Digit1' },
  { symbol: '♡', alt: true, shift: true, ctrl: false, meta: false, code: 'Digit2' },
  { symbol: '♪', alt: true, shift: true, ctrl: false, meta: false, code: 'Digit3' },
  { symbol: '☆', alt: true, shift: true, ctrl: false, meta: false, code: 'Digit4' },
  { symbol: '★', alt: true, shift: true, ctrl: false, meta: false, code: 'Digit5' }
];

let jsymShortcuts = null;      // current 5-slot config (normalized)
// Edits go to "draft"; the active config only changes when the user saves
const JSYM_EDIT_STATE = { active: false, picking: null, recording: null, draft: null };

function isMacPlatform() {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
}

function codeLabel(code) {
  if (!code) return "";
  let m = /^Digit(\d)$/.exec(code); if (m) return m[1];
  m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  m = /^Numpad(\d)$/.exec(code); if (m) return m[1];
  return code;
}

function comboLabel(c) {
  if (!c) return "";
  const mods = [];
  if (c.ctrl) mods.push(isMacPlatform() ? "⌃" : "Ctrl");
  if (c.alt) mods.push(isMacPlatform() ? "⌥" : "Alt");
  if (c.shift) mods.push("Shift");
  if (c.meta) mods.push(isMacPlatform() ? "⌘" : "Meta");
  mods.push(codeLabel(c.code));
  return mods.join("+");
}

function comboKey(c) {
  return [!!c.alt, !!c.ctrl, !!c.meta, !!c.shift, c.code || ""].join("|");
}

function comboMatches(c, e) {
  return !!c.alt === !!e.altKey &&
    !!c.ctrl === !!e.ctrlKey &&
    !!c.meta === !!e.metaKey &&
    !!c.shift === !!e.shiftKey &&
    c.code === e.code;
}

function normalizeJsymShortcuts(raw) {
  const out = [];
  for (let i = 0; i < JSYM_DEFAULT_SHORTCUTS.length; i++) {
    const d = JSYM_DEFAULT_SHORTCUTS[i];
    const r = raw && raw[i];
    // A stored slot is trusted only if its symbol is still in the panel pool;
    // anything corrupt or out-of-pool falls back to the default slot.
    if (r && typeof r === "object" && typeof r.code === "string" && JSYM_LIST.includes(r.symbol)) {
      out.push({
        symbol: r.symbol,
        alt: !!r.alt, ctrl: !!r.ctrl, meta: !!r.meta, shift: !!r.shift,
        code: r.code
      });
    } else {
      out.push({ ...d });
    }
  }
  return out;
}

function loadJsymShortcuts() {
  // Activate defaults immediately so shortcuts work before storage resolves;
  // the persisted config then overrides once chrome.storage.local returns.
  jsymShortcuts = normalizeJsymShortcuts(null);
  if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
    document.documentElement.setAttribute("data-mt-jsym-ready", "1");
    return;
  }
  chrome.storage.local.get("mt-jsym-shortcuts", (data) => {
    jsymShortcuts = normalizeJsymShortcuts(data && data["mt-jsym-shortcuts"]);
    document.documentElement.setAttribute("data-mt-jsym-ready", "1");
  });
}

function openJsymPanelPublic() {
  const box = document.getElementById("mt-jsym-modal-box");
  if (!box) return;
  positionJsymModal(box);
  box.classList.add("mt-active");
}

function insertSymbolShortcut(sym) {
  if (!isEditableTarget(document.activeElement)) {
    openJsymPanelPublic();
    showJsymHint("请先点击翻译输入框，再按快捷键");
    return;
  }
  insertSymbol(sym);
}

function handleJsymGlobalKeydown(e) {
  if (!jsymShortcuts) return;
  // Ignore key auto-repeat so holding a combo doesn't insert the symbol repeatedly.
  if (e.repeat) return;
  if (JSYM_EDIT_STATE.recording != null) {
    captureRecordedCombo(e);
    return;
  }
  for (let i = 0; i < jsymShortcuts.length; i++) {
    if (comboMatches(jsymShortcuts[i], e)) {
      e.preventDefault();
      e.stopPropagation();
      if (!isExtensionAlive()) {
        showReloadNotice();
        return;
      }
      insertSymbolShortcut(jsymShortcuts[i].symbol);
      return;
    }
  }
}

function buildJsymSymbolGrid(body) {
  if (!body) return;
  body.innerHTML = "";
  JSYM_LIST.forEach((sym) => {
    const btn = document.createElement("button");
    btn.className = "mt-jsym-sym-btn";
    btn.textContent = sym;
    btn.title = sym;
    // Keep focus on the translation input: mousedown would normally steal focus,
    // preventDefault() blocks that while still letting the click event fire.
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      insertSymbol(sym);
    });
    body.appendChild(btn);
  });
}

function renderJsymPanelContent() {
  if (!jsymShortcuts) jsymShortcuts = normalizeJsymShortcuts(null);
  const body = document.getElementById("mt-jsym-body");
  if (!body) return;
  if (JSYM_EDIT_STATE.active) {
    body.classList.add("mt-jsym-edit-mode");
    body.innerHTML = buildJsymEditorHtml();
  } else {
    body.classList.remove("mt-jsym-edit-mode");
    buildJsymSymbolGrid(body);
  }
}

function buildJsymEditorHtml() {
  const rows = JSYM_EDIT_STATE.draft.map((s, i) => {
    const recording = JSYM_EDIT_STATE.recording === i;
    const picking = JSYM_EDIT_STATE.picking === i;
    const comboText = comboLabel(s);
    return `
      <div class="mt-jsym-edit-row" data-slot="${i}">
        <span class="mt-jsym-edit-idx">${i + 1}</span>
        <span class="mt-jsym-edit-sym">${escapeHtml(s.symbol)}</span>
        <span class="mt-jsym-edit-combo">${escapeHtml(comboText)}${recording ? '<em class="mt-jsym-edit-recording">请按键… Esc 取消</em>' : ""}</span>
        <button class="mt-jsym-edit-act" data-act="pick">换符号</button>
        <button class="mt-jsym-edit-act" data-act="record">录按键</button>
      </div>
      ${picking ? buildJsymPicker(i) : ""}
    `;
  }).join("");
  return `
    <div class="mt-jsym-edit-head">自定义快捷键</div>
    <div class="mt-jsym-edit-list">${rows}</div>
    <div class="mt-jsym-edit-actions">
      <button class="mt-jsym-edit-act" data-act="save">保存</button>
      <button class="mt-jsym-edit-act" data-act="cancel">取消</button>
    </div>
  `;
}

function buildJsymPicker(i) {
  const btns = JSYM_LIST.map((sym) =>
    `<button class="mt-jsym-pick-sym" data-slot="${i}" data-symbol="${escapeHtml(sym)}">${escapeHtml(sym)}</button>`
  ).join("");
  return `<div class="mt-jsym-picker">${btns}</div>`;
}

function handleJsymEditorClick(e) {
  const pickBtn = e.target.closest("[data-act='pick']");
  if (pickBtn) {
    const slot = parseInt(pickBtn.closest(".mt-jsym-edit-row").dataset.slot, 10);
    JSYM_EDIT_STATE.picking = JSYM_EDIT_STATE.picking === slot ? null : slot;
    JSYM_EDIT_STATE.recording = null;
    renderJsymPanelContent();
    return;
  }
  const recBtn = e.target.closest("[data-act='record']");
  if (recBtn) {
    const slot = parseInt(recBtn.closest(".mt-jsym-edit-row").dataset.slot, 10);
    JSYM_EDIT_STATE.picking = null;
    JSYM_EDIT_STATE.recording = slot;
    renderJsymPanelContent();
    return;
  }
  const pickSym = e.target.closest(".mt-jsym-pick-sym");
  if (pickSym) {
    const slot = parseInt(pickSym.dataset.slot, 10);
    JSYM_EDIT_STATE.draft[slot].symbol = pickSym.dataset.symbol;
    JSYM_EDIT_STATE.picking = null;
    renderJsymPanelContent();
    return;
  }
  if (e.target.closest("[data-act='save']")) {
    saveJsymShortcuts();
    return;
  }
  if (e.target.closest("[data-act='cancel']")) closeJsymEditor();
}

function closeJsymEditor() {
  JSYM_EDIT_STATE.active = false;
  JSYM_EDIT_STATE.picking = null;
  JSYM_EDIT_STATE.recording = null;
  JSYM_EDIT_STATE.draft = null;
  renderJsymPanelContent();
}

function saveJsymShortcuts() {
  const draft = JSYM_EDIT_STATE.draft;
  const seen = new Set();
  for (let i = 0; i < draft.length; i++) {
    const key = comboKey(draft[i]);
    if (seen.has(key)) {
      showJsymHint(`第 ${i + 1} 个槽位的按键组合与其他槽位重复`);
      return;
    }
    seen.add(key);
  }
  const payload = draft.map((s) => ({
    symbol: s.symbol, alt: s.alt, ctrl: s.ctrl, meta: s.meta, shift: s.shift, code: s.code
  }));
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.local.set({ "mt-jsym-shortcuts": payload }, () => {
      showJsymHint("快捷键已保存");
    });
  }
  jsymShortcuts = draft;
  closeJsymEditor();
}

function captureRecordedCombo(e) {
  const slot = JSYM_EDIT_STATE.recording;
  const draft = JSYM_EDIT_STATE.draft;
  // A modifier key by itself is not a main key — let it pass through and keep
  // recording so the next keydown (Digit1 etc., with modifiers held) is the combo.
  if (e.key === "Alt" || e.key === "Shift" || e.key === "Control" || e.key === "Meta") {
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    JSYM_EDIT_STATE.recording = null;
    renderJsymPanelContent();
    return;
  }
  // Recording must not swallow normal typing: a bare key is rejected with a hint
  // but still allowed to reach the page.
  if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    showJsymHint("快捷键需至少包含一个修饰键（Alt / Ctrl / ⌘ / Shift）");
    return;
  }
  if (!e.code) {
    showJsymHint("无法识别该按键，请重试");
    return;
  }
  const combo = { alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, code: e.code };
  for (let i = 0; i < draft.length; i++) {
    if (i !== slot && comboKey(draft[i]) === comboKey(combo)) {
      e.preventDefault();
      e.stopPropagation();
      showJsymHint(`该组合已分配给第 ${i + 1} 个槽位`);
      return;
    }
  }
  e.preventDefault();
  e.stopPropagation();
  draft[slot] = { ...draft[slot], ...combo };
  JSYM_EDIT_STATE.recording = null;
  renderJsymPanelContent();
}

function initJsymEditor() {
  const body = document.getElementById("mt-jsym-body");
  if (body) body.addEventListener("click", handleJsymEditorClick);
}

// Only the response of the latest lookup may be rendered
let latestJdictLookup = 0;
let latestMwikiLookup = 0;

function doJdictSearch() {
  const inputElem = document.getElementById("mt-jdict-input");
  const bodyElem = document.getElementById("mt-jdict-body");
  if (!inputElem || !bodyElem) return;

  const query = inputElem.value.trim();
  if (!query) {
    inputElem.focus();
    return;
  }

  const activeTab = document.querySelector("#mt-jdict-tabs .mt-jdict-tab.mt-active");
  const dictType = activeTab ? activeTab.getAttribute("data-dict-type") : "cjjc";
  const dictName = (dictType === "ja") ? "Weblio 国語" : "MOJi 辞書";

  bodyElem.innerHTML = `
    <div class="mt-jdict-loading">
      <svg class="mt-sf-icon" style="animation: sf-spin 1s infinite linear; width: 24px; height: 24px; color: var(--mt-sf-blue);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
        <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
        <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
      </svg>
      <div style="margin-top: 10px; font-size: 13px; color: var(--mt-text-sub);">正在查询 ${dictName}...</div>
    </div>
  `;

  const lookupId = ++latestJdictLookup;
  safeSendMessage({ type: "FETCH_DICT", query, dictType }, (res) => {
    if (lookupId !== latestJdictLookup) return;
    if (!res || !res.success) {
      const errMsg = (res && res.error) ? res.error : "网络请求失败，请稍后再试";
      renderJdictError(errMsg, res ? res.targetUrl : null, query);
      return;
    }

    if (res.source === "moji") {
      renderMojiResults(res, query);
    } else if (res.notFound) {
      renderWeblioNotFound(query, res.targetUrl);
    } else {
      parseAndRenderWeblio(res.html, res.dictType, res.query, res.targetUrl);
    }
  });
}

function renderMojiResults(res, query) {
  const bodyElem = document.getElementById("mt-jdict-body");
  if (!bodyElem) return;

  const targetUrl = res.targetUrl || `https://www.mojidict.com/search/${encodeURIComponent(query)}`;
  const words = res.words;

  if (!words || words.length === 0) {
    bodyElem.innerHTML = `
      <div class="mt-jdict-notfound">
        <div style="font-size: 28px; margin-bottom: 8px;">🔍</div>
        <div class="mt-jdict-notfound-title">MOJi 辞書未找到与“${escapeHtml(query)}”匹配的词条</div>
        <div class="mt-jdict-notfound-sub">您可以尝试切换到“日日 (Weblio国語)”Tab 查询 Weblio 国语词典，或前往 MOJi 官网。</div>
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-jdict-link-btn">在 MOJi 辞書网页版中查看 ↗</a>
      </div>
    `;
    return;
  }

  let htmlContent = "";
  words.forEach(w => {
    let pronuncHtml = w.pronunc ? `<span class="mt-moji-pronunc">${escapeHtml(w.pronunc)}</span>` : "";
    let accentHtml = w.accent ? `<span class="mt-moji-accent">${escapeHtml(w.accent)}</span>` : "";

    let detailsHtml = "";
    if (w.details && w.details.length > 0) {
      w.details.forEach(d => {
        let tagHtml = d.title ? `<span class="mt-moji-tag">${escapeHtml(d.title)}</span>` : "";
        let textHtml = d.text ? `<div class="mt-moji-def-text">${escapeHtml(d.text)}</div>` : "";
        detailsHtml += `
          <div class="mt-moji-detail-item">
            ${tagHtml}
            ${textHtml}
          </div>
        `;
      });
    } else if (w.excerpt) {
      detailsHtml = `<div class="mt-moji-def-text">${escapeHtml(w.excerpt)}</div>`;
    }

    let examplesHtml = "";
    if (w.examples && w.examples.length > 0) {
      let exListHtml = "";
      w.examples.forEach(ex => {
        exListHtml += `
          <div class="mt-moji-ex-item">
            <div class="mt-moji-ex-title">${escapeHtml(ex.title)}</div>
            ${ex.trans ? `<div class="mt-moji-ex-trans">${escapeHtml(ex.trans)}</div>` : ""}
          </div>
        `;
      });
      examplesHtml = `
        <div class="mt-moji-examples">
          <div class="mt-moji-ex-header">例句 / 例文</div>
          ${exListHtml}
        </div>
      `;
    }

    htmlContent += `
      <div class="mt-jdict-card mt-moji-card">
        <div class="mt-moji-header">
          <span class="mt-moji-spell">${escapeHtml(w.spell)}</span>
          ${pronuncHtml}
          ${accentHtml}
        </div>
        <div class="mt-moji-details">
          ${detailsHtml}
        </div>
        ${examplesHtml}
      </div>
    `;
  });

  bodyElem.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:10px;">
      ${htmlContent}
      <div class="mt-jdict-footer-link">
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-jdict-link-btn">在 MOJi 辞書查看完整原网页 ↗</a>
      </div>
    </div>
  `;
}

// 词条来自外部网站：只重建白名单内的标签和属性，不把原始 HTML 插入页面
const SAFE_ENTRY_TAGS = new Set([
  "A", "ABBR", "B", "BDI", "BLOCKQUOTE", "BR", "CITE", "CODE", "DD", "DEL", "DIV", "DL", "DT", "EM",
  "FIGCAPTION", "FIGURE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "I", "IMG", "LI", "OL", "P", "PRE",
  "RP", "RT", "RUBY", "S", "SECTION", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "TABLE", "TBODY", "TD",
  "TFOOT", "TH", "THEAD", "TR", "U", "UL", "WBR"
]);
const DROPPED_ENTRY_TAGS = new Set([
  "SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "SELECT", "BUTTON",
  "SVG", "MATH", "VIDEO", "AUDIO"
]);
const SAFE_ENTRY_IMAGE_HOSTS = ["weblio.jp", "wikimedia.org", "wikipedia.org"];

function toSafeUrl(value, baseUrl, protocols) {
  if (!value) return null;
  try {
    const url = new URL(value, baseUrl);
    return protocols.includes(url.protocol) ? url : null;
  } catch (e) {
    return null;
  }
}

function appendSafeChildren(source, target, baseUrl) {
  source.childNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.textContent));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName.toUpperCase();
    if (DROPPED_ENTRY_TAGS.has(tag)) return;
    if (node.style && (node.style.display === "none" || node.style.visibility === "hidden")) return;
    if (!SAFE_ENTRY_TAGS.has(tag)) {
      appendSafeChildren(node, target, baseUrl);
      return;
    }

    const el = document.createElement(tag);
    if (tag === "IMG") {
      const url = toSafeUrl(node.getAttribute("src"), baseUrl, ["https:"]);
      if (!url || !SAFE_ENTRY_IMAGE_HOSTS.some(h => url.hostname === h || url.hostname.endsWith("." + h))) return;
      el.src = url.href;
      el.alt = node.getAttribute("alt") || "";
    } else if (tag === "A") {
      const url = toSafeUrl(node.getAttribute("href"), baseUrl, ["https:", "http:"]);
      if (url) {
        el.href = url.href;
        el.target = "_blank";
        el.rel = "noopener noreferrer";
      }
    }
    ["colspan", "rowspan", "width", "height"].forEach(name => {
      const value = node.getAttribute(name);
      if (value && /^\d{1,4}%?$/.test(value)) el.setAttribute(name, value);
    });
    if (node.classList.contains("midashigo")) el.className = "midashigo";

    appendSafeChildren(node, el, baseUrl);
    target.appendChild(el);
  });
}

function renderWeblioNotFound(query, targetUrl) {
  const bodyElem = document.getElementById("mt-jdict-body");
  if (!bodyElem) return;
  bodyElem.innerHTML = `
    <div class="mt-jdict-notfound">
      <div style="font-size: 28px; margin-bottom: 8px;">🔍</div>
      <div class="mt-jdict-notfound-title">未找到与“${escapeHtml(query)}”匹配的词条</div>
      <div class="mt-jdict-notfound-sub">您可以切换到“日中 / 中日 (MOJi)”Tab 查询，或在 Weblio 官网直接查看。</div>
      <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-jdict-link-btn">在 Weblio 网页版中查看 ↗</a>
    </div>
  `;
}

function parseAndRenderWeblio(html, dictType, query, targetUrl) {
  const bodyElem = document.getElementById("mt-jdict-body");
  if (!bodyElem) return;

  if (!html || typeof html !== "string") {
    renderJdictError("未能获取到词条数据", targetUrl, query);
    return;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    // Remove noise
    doc.querySelectorAll("script, style, iframe, .ad, .google-auto-placed, #header, #footer, #side, .wrpLnk, .netdic-sub-head, .wrpHead, .link-to-top").forEach(el => el.remove());

    const bodyText = doc.body ? doc.body.textContent : "";
    const isNotFound = bodyText.includes("一致する見出し語は見つかりませんでした") ||
      bodyText.includes("該当する項目は見つかりませんでした") ||
      bodyText.includes("404 Not Found") ||
      (!doc.querySelector(".kiji") && !doc.querySelector(".tit-Midashi") && !doc.querySelector("#main"));

    if (isNotFound) {
      renderWeblioNotFound(query, targetUrl);
      return;
    }

    let kijiNodes = doc.querySelectorAll(".kiji");
    if (!kijiNodes || kijiNodes.length === 0) {
      kijiNodes = doc.querySelectorAll("#main");
    }

    const baseUrl = targetUrl || (dictType === "ja" ? "https://www.weblio.jp/" : "https://cjjc.weblio.jp/");
    const sourceNodes = kijiNodes.length > 0 ? Array.from(kijiNodes) : [doc.body];
    const cards = sourceNodes.map(node => {
      const card = document.createElement("div");
      card.className = "mt-jdict-card";
      appendSafeChildren(node, card, baseUrl);
      return card;
    });

    bodyElem.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div class="mt-jdict-footer-link">
          <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-jdict-link-btn">在 Weblio 查看完整原网页 ↗</a>
        </div>
      </div>
    `;
    bodyElem.firstElementChild.prepend(...cards);
  } catch (err) {
    console.error("[MT] Parse Weblio error:", err);
    renderJdictError("解析词条时出错", targetUrl, query);
  }
}

function renderJdictError(errMsg, targetUrl, query) {
  const bodyElem = document.getElementById("mt-jdict-body");
  if (!bodyElem) return;
  bodyElem.innerHTML = `
    <div class="mt-jdict-notfound">
      <div style="font-size: 28px; margin-bottom: 8px;">⚠️</div>
      <div class="mt-jdict-notfound-title">${escapeHtml(errMsg)}</div>
      <div class="mt-lookup-actions">
        <button type="button" class="mt-jdict-link-btn">重试</button>
        ${targetUrl ? `<a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-jdict-link-btn">前往网页版查看 ↗</a>` : ""}
      </div>
    </div>
  `;
  bodyElem.querySelector("button").addEventListener("click", () => {
    document.getElementById("mt-jdict-input").value = query;
    doJdictSearch();
  });
}

function doMwikiSearch() {
  const inputElem = document.getElementById("mt-mwiki-input");
  const bodyElem = document.getElementById("mt-mwiki-body");
  if (!inputElem || !bodyElem) return;

  const query = inputElem.value.trim();
  if (!query) {
    inputElem.focus();
    return;
  }

  const activeTab = document.querySelector("#mt-mwiki-tabs .mt-mwiki-tab.mt-active");
  const wikiType = activeTab ? activeTab.getAttribute("data-wiki-type") : "moegirl";
  const wikiName = (wikiType === "pixiv") ? "Pixiv 百科" : "萌娘百科";

  bodyElem.innerHTML = `
    <div class="mt-mwiki-loading">
      <svg class="mt-sf-icon" style="animation: sf-spin 1s infinite linear; width: 24px; height: 24px; color: var(--mt-sf-blue);" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
        <path d="M21.5 2v6h-6M2.5 22v-6h6"/>
        <path d="M2 11.5a10 10 0 0 1 18.8-4.3L21.5 8M2.5 16l1 1A10 10 0 0 0 22 12.5"/>
      </svg>
      <div style="margin-top: 10px; font-size: 13px; color: var(--mt-text-sub);">正在查询 ${wikiName}...</div>
    </div>
  `;

  const lookupId = ++latestMwikiLookup;
  safeSendMessage({ type: "FETCH_MEME_WIKI", query, wikiType }, (res) => {
    if (lookupId !== latestMwikiLookup) return;
    if (!res || !res.success) {
      const errMsg = (res && res.error) ? res.error : "网络请求失败，请稍后再试";
      renderMwikiError(errMsg, res ? res.targetUrl : null, query);
      return;
    }

    if (res.source === "moegirl") {
      renderMoegirlResults(res, query);
    } else if (res.notFound) {
      renderPixivNotFound(query, res.targetUrl);
    } else {
      parseAndRenderPixiv(res, res.query, res.targetUrl);
    }
  });
}

function renderMwikiError(errMsg, targetUrl, query) {
  const bodyElem = document.getElementById("mt-mwiki-body");
  if (!bodyElem) return;

  let linkBtn = targetUrl
    ? `<a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-mwiki-link-btn">前往网页端搜索 ↗</a>`
    : "";

  bodyElem.innerHTML = `
    <div class="mt-mwiki-notfound">
      <div style="font-size: 28px; margin-bottom: 8px;">⚠️</div>
      <div class="mt-mwiki-notfound-title">${escapeHtml(errMsg)}</div>
      <div class="mt-lookup-actions">
        <button type="button" class="mt-mwiki-link-btn">重试</button>
        ${linkBtn}
      </div>
    </div>
  `;
  bodyElem.querySelector("button").addEventListener("click", () => {
    document.getElementById("mt-mwiki-input").value = query;
    doMwikiSearch();
  });
}

function renderMoegirlResults(res, query) {
  const bodyElem = document.getElementById("mt-mwiki-body");
  if (!bodyElem) return;

  const targetUrl = res.targetUrl || `https://zh.moegirl.org.cn/index.php?search=${encodeURIComponent(query)}`;
  const results = res.results || [];
  const title = res.title;
  const extract = res.extract;
  const thumbnail = res.thumbnail;

  if ((!results || results.length === 0) && !title) {
    bodyElem.innerHTML = `
      <div class="mt-mwiki-notfound">
        <div style="font-size: 28px; margin-bottom: 8px;">🔍</div>
        <div class="mt-mwiki-notfound-title">萌娘百科未找到与“${escapeHtml(query)}”匹配的词条</div>
        <div class="mt-mwiki-notfound-sub">您可以尝试切换到“Pixiv百科”Tab 查询，或直接前往萌娘百科。</div>
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-mwiki-link-btn">在萌娘百科网页版查看 ↗</a>
      </div>
    `;
    return;
  }

  let mainCardHtml = "";
  if (title) {
    let thumbHtml = thumbnail ? `<img src="${escapeHtml(thumbnail)}" class="mt-mwiki-thumb" alt="${escapeHtml(title)}" />` : "";
    let extractHtml = extract ? `<div class="mt-mwiki-extract">${escapeHtml(extract)}</div>` : "";
    mainCardHtml = `
      <div class="mt-mwiki-card">
        <div class="mt-mwiki-card-title">
          <span>${escapeHtml(title)}</span>
        </div>
        ${thumbHtml}
        ${extractHtml}
      </div>
    `;
  }

  let subItemsHtml = "";
  if (results && results.length > 1) {
    let listHtml = "";
    results.slice(1).forEach(item => {
      listHtml += `
        <div class="mt-mwiki-subitem">
          <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="mt-mwiki-subitem-title">${escapeHtml(item.title)} ↗</a>
          ${item.snippet ? `<div class="mt-mwiki-subitem-snippet">${escapeHtml(item.snippet)}...</div>` : ""}
        </div>
      `;
    });
    subItemsHtml = `
      <div style="margin-top:12px;">
        <div style="font-size:12px; font-weight:600; color:var(--mt-text-sub); margin-bottom:6px;">相关搜索条目：</div>
        ${listHtml}
      </div>
    `;
  }

  bodyElem.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:10px;">
      ${mainCardHtml}
      ${subItemsHtml}
      <div class="mt-mwiki-footer-link">
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-mwiki-link-btn">在萌娘百科查看原网页 ↗</a>
      </div>
    </div>
  `;
}

function renderPixivNotFound(query, targetUrl) {
  const bodyElem = document.getElementById("mt-mwiki-body");
  if (!bodyElem) return;
  bodyElem.innerHTML = `
    <div class="mt-mwiki-notfound">
      <div style="font-size: 28px; margin-bottom: 8px;">🔍</div>
      <div class="mt-mwiki-notfound-title">Pixiv百科未找到与“${escapeHtml(query)}”匹配的词条</div>
      <div class="mt-mwiki-notfound-sub">您可以尝试切换到“萌娘百科”Tab 查询，或直接前往 Pixiv 百科事典。</div>
      <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-mwiki-link-btn">在 Pixiv 百科查看原网页 ↗</a>
    </div>
  `;
}

function parseAndRenderPixiv(res, query, targetUrl) {
  const bodyElem = document.getElementById("mt-mwiki-body");
  if (!bodyElem) return;

  const html = typeof res === "string" ? res : (res ? res.html : "");
  const titleFromBg = typeof res === "object" ? res.title : "";
  const extractFromBg = typeof res === "object" ? res.extract : "";
  const thumbFromBg = typeof res === "object" ? res.thumbnail : "";

  let articleTitle = titleFromBg || query;
  let summaryText = extractFromBg || "";
  let mainImgSrc = thumbFromBg || "";

  if (html && typeof html === "string") {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");

      doc.querySelectorAll("script, style, iframe, .ad, header, footer, #header, #footer").forEach(el => el.remove());

      const bodyText = doc.body ? doc.body.textContent : "";
      const isNotFound = bodyText.includes("該当する記事はありません") ||
        bodyText.includes("お探しの記事は見つかりませんでした") ||
        bodyText.includes("404 Not Found");

      if (isNotFound && !summaryText) {
        renderPixivNotFound(query, targetUrl);
        return;
      }

      if (!articleTitle || articleTitle === query) {
        const titleEl = doc.querySelector(".article-title") || doc.querySelector("h1.title") || doc.querySelector("h1");
        if (titleEl) articleTitle = titleEl.textContent.trim();
      }

      if (!summaryText) {
        const summaryEl = doc.querySelector(".article-summary") || doc.querySelector(".summary") || doc.querySelector(".lead") || doc.querySelector("p");
        if (summaryEl) summaryText = summaryEl.textContent.trim();
      }

      if (!mainImgSrc) {
        const mainImgEl = doc.querySelector(".main-image img") || doc.querySelector(".article-body img") || doc.querySelector(".pixiv-image img");
        if (mainImgEl) {
          mainImgSrc = mainImgEl.getAttribute("src") || mainImgEl.getAttribute("data-src") || "";
          if (mainImgSrc && mainImgSrc.startsWith("//")) {
            mainImgSrc = "https:" + mainImgSrc;
          }
        }
      }
    } catch (e) {
      console.warn("[Content] Pixiv DOMParser parse fallback:", e);
    }
  }

  let thumbHtml = mainImgSrc ? `<img src="${escapeHtml(mainImgSrc)}" class="mt-mwiki-thumb" alt="${escapeHtml(articleTitle)}" />` : "";
  let summaryHtml = summaryText ? `<div class="mt-mwiki-extract">${escapeHtml(summaryText)}</div>` : "";

  bodyElem.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:10px;">
      <div class="mt-mwiki-card">
        <div class="mt-mwiki-card-title">
          <span>${escapeHtml(articleTitle)}</span>
        </div>
        ${thumbHtml}
        ${summaryHtml}
      </div>
      <div class="mt-mwiki-footer-link">
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="mt-mwiki-link-btn">在 Pixiv 百科查看原网页 ↗</a>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Execute on load
syncAccount();
// A page that still holds the widget of an earlier version keeps it until it is refreshed;
// binding here again would handle every shortcut twice.
if (!document.getElementById("mt-floating-widget-root")) {
  initFloatingWidget();
  loadJsymShortcuts();
  document.addEventListener("keydown", handleJsymGlobalKeydown, true);
  initJsymEditor();
}

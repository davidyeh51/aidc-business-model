import {
  AUDIENCES,
  HOT_KEYWORDS,
  KEY_AUDIENCES,
  KIND_LABELS,
  NOTE_CATEGORIES,
  PILLARS,
  SITE_COLUMNS,
  SITE_REGIONS,
  SITE_STATUSES,
  SITE_VERDICTS,
  calcSiteReadiness,
  findDecks,
} from "./search.js?v=2";

const API_URL = "https://cowljafosekwvxithwjd.supabase.co/functions/v1/aidc-business-model";

const gate = document.querySelector("#gate");
const screen = document.querySelector("#screen");
const nav = document.querySelector("#nav");
const loginForm = document.querySelector("#login");
const loginInput = document.querySelector("#access-key");
const loginMessage = document.querySelector("#login-message");
const validityEl = document.querySelector("#validity");
const expiryAlert = document.querySelector("#expiry-alert");
const expiryAlertText = document.querySelector("#expiry-alert-text");
const expiryAlertAction = document.querySelector("#expiry-alert-action");

const state = {
  key: "",
  member: null,
  decks: [],
  siteCount: 0,
  query: "",
  pillar: "",
  audience: "",
  notesOpen: false,
  presentMode: false,
};

let navTicket = 0;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "value") node.value = v;
    else if (v !== false && v != null) node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const child of children.flat(Infinity)) {
    if (child != null && child !== false) node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

const btn = (label, onclick, extra = {}) =>
  el("button", { type: "button", class: "btn", onclick, ...extra }, label);

const formatDateTime = (iso) =>
  iso
    ? new Intl.DateTimeFormat("zh-TW", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Taipei",
      }).format(new Date(iso))
    : "—";

const deckRoute = (id, page = 1) => `#deck/${id}/${page}`;

async function api(action, payload = {}, key = state.key) {
  const response = await fetch(API_URL, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ ...payload, action }),
  });
  if (!response.ok) {
    throw Object.assign(new Error("Request failed"), { status: response.status });
  }
  return response.json();
}

function updateValidityUI(member) {
  if (!member) {
    validityEl.textContent = "存取金鑰有效期：60 天強制輪替";
    expiryAlert.hidden = true;
    return;
  }
  const days = member.days_remaining ?? 0;
  validityEl.textContent = `持有人：${member.label} ｜ 金鑰到期（台北）：${formatDateTime(member.expires_at)}（剩餘 ${days} 天）`;
  if (days <= 14) {
    expiryAlertText.textContent = `⚠ 提醒：您目前的存取金鑰將於 ${days} 天後到期（${formatDateTime(member.expires_at)}），依安全規範每 60 天須換發一次。`;
    expiryAlertAction.hidden = member.role !== "admin";
    expiryAlert.hidden = false;
  } else {
    expiryAlert.hidden = true;
  }
}

function exitPresentMode() {
  state.presentMode = false;
  document.body.classList.remove("present-mode");
}

function clearSession(message = "金鑰採 SHA-256 雜湊驗證，自簽發起有效 60 天，到期即停止存取。") {
  navTicket += 1;
  exitPresentMode();
  Object.assign(state, {
    key: "",
    member: null,
    decks: [],
    siteCount: 0,
    query: "",
    pillar: "",
    audience: "",
    notesOpen: false,
  });
  screen.replaceChildren();
  screen.hidden = true;
  nav.hidden = true;
  updateValidityUI(null);
  gate.hidden = false;
  loginInput.value = "";
  loginMessage.textContent = message;
  loginInput.focus();
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submit = loginForm.querySelector("button");
  const key = loginInput.value.trim();
  submit.disabled = true;
  loginMessage.textContent = "正在驗證金鑰並載入授權簡報目錄…";
  try {
    const { member, decks, site_count } = await api("catalog", { login: true }, key);
    Object.assign(state, { key, member, decks, siteCount: Number(site_count) || 0 });
    loginInput.value = "";
    gate.hidden = true;
    nav.hidden = false;
    screen.hidden = false;
    document.querySelector("#admin-nav").hidden = member.role !== "admin";
    updateValidityUI(member);
    render();
  } catch (err) {
    loginMessage.textContent =
      err.status === 401
        ? "金鑰無效、已撤銷或超過 60 天效期。請向管理員申請換發新金鑰。"
        : "暫時無法連線至 Supabase 驗證服務，請稍後重試。";
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("#logout").addEventListener("click", () => {
  location.hash = "home";
  clearSession("已安全登出。本系統不保留瀏覽器金鑰快取，下次進入須重新驗證。");
});

async function checkSession() {
  if (!state.key) return;
  const activeKey = state.key;
  if (new Date(state.member.expires_at).getTime() <= Date.now()) {
    clearSession("金鑰已超過 60 天效期。請使用新金鑰重新登入。");
    return;
  }
  try {
    const { member } = await api("session", {}, activeKey);
    if (state.key === activeKey) {
      state.member = member;
      updateValidityUI(member);
    }
  } catch (err) {
    if (state.key === activeKey && err.status === 401) {
      clearSession("金鑰已失效或遭撤銷。請使用管理員新換發之金鑰登入。");
    }
  }
}

setInterval(checkSession, 60_000);
window.addEventListener("focus", checkSession);
window.addEventListener("hashchange", () => render());

function openZoomModal(src, title) {
  const close = () => {
    modal.remove();
    document.removeEventListener("keydown", onEsc);
  };
  const onEsc = (e) => {
    if (e.key === "Escape") close();
  };
  const modal = el(
    "div",
    { class: "zoom-modal", role: "dialog", "aria-modal": "true", onclick: (e) => { if (e.target === modal) close(); } },
    el(
      "div",
      { class: "zoom-inner" },
      el("div", { class: "zoom-head" }, el("strong", {}, title), btn("關閉放大", close, { class: "btn sm" })),
      el("img", { src, alt: title }),
    ),
  );
  document.addEventListener("keydown", onEsc);
  document.body.append(modal);
}

/* ---------- Home & Pillar Views ---------- */
function renderHome(fixedPillar = "") {
  exitPresentMode();
  const activePillar = fixedPillar || state.pillar;
  const pillarInfo = PILLARS.find((p) => p.code === activePillar);

  const resultMeta = el("div", { class: "result-meta", role: "status" });
  const resultsWrap = el("div", { id: "deck-results" });

  const refreshResults = () => {
    const currentPillar = fixedPillar || state.pillar;
    const matches = findDecks(state.decks, {
      query: state.query,
      pillar: currentPillar,
      audience: state.audience,
    });
    const pObj = PILLARS.find((p) => p.code === currentPillar);
    resultMeta.replaceChildren(
      el("span", {}, `共找到 ${matches.length} 套符合條件的會議簡報${pObj ? `（章節：${pObj.code} ${pObj.name}）` : ""}`),
      (state.query || (!fixedPillar && state.pillar) || state.audience)
        ? btn("清除篩選", () => {
            state.query = "";
            if (!fixedPillar) state.pillar = "";
            state.audience = "";
            renderHome(fixedPillar);
          }, { class: "btn sm ghost" })
        : null,
    );

    if (!matches.length) {
      resultsWrap.replaceChildren(
        el(
          "div",
          { class: "empty-box" },
          el("h3", {}, pObj ? `${pObj.code} ${pObj.name}｜預留擴充槽位` : "找不到符合條件的簡報"),
          el(
            "p",
            {},
            pObj && !state.query
              ? `本章節已於 6.X AIDC 架構中完成預留（範圍：${pObj.desc}）。未來新增本類會議簡報時，只需將符合格式之 JSON 透過管理端寫入 Supabase「aidc_bm_decks」資料表並指定 pillar: "${pObj.code}"，首頁、搜尋與直達連結將自動更新。`
              : "目前搜尋條件沒有對應結果。建議嘗試熱門關鍵字（如「4.7 元」、「SPV」、「250 元」、「模型 A」）或切換至全部章節。",
          ),
          pObj && !state.query
            ? el(
                "pre",
                { class: "code-hint" },
                `{ "id": "meeting-2026-xx", "pillar": "${pObj.code}", "pillar_name": "${pObj.name}", "date": "2026-12-XX", "slides": [/* 600s 麥肯錫 10 分鐘結構 */] }`,
              )
            : null,
        ),
      );
      return;
    }

    resultsWrap.replaceChildren(
      el(
        "div",
        { class: "deck-list" },
        matches.map(({ deck, matchPage, snippet }) => {
          const targetPage = matchPage >= 0 ? matchPage + 1 : 1;
          return el(
            "article",
            { class: `deck-card ${deck.kind === "client_pitch" ? "client" : ""}` },
            el(
              "div",
              { class: "deck-card-meta" },
              el("span", { class: "badge teal" }, `${deck.pillar} ${deck.pillar_name}`),
              el("span", { class: "badge blue" }, KIND_LABELS[deck.kind] ?? deck.kind),
              el("span", { class: "badge slate" }, `${deck.slides.length} 頁 · ${Math.round((deck.total_seconds || 600) / 60)} 分鐘`),
              deck.note_count ? el("span", { class: "badge amber" }, `${deck.note_count} 則團隊備忘`) : null,
            ),
            el("h3", {}, el("a", { href: deckRoute(deck.id, targetPage) }, deck.title)),
            el("p", { class: "subtitle" }, deck.subtitle),
            el("p", { class: "summary" }, deck.summary),
            matchPage >= 0
              ? el(
                  "div",
                  { class: "match-box" },
                  el("strong", {}, `命中第 ${targetPage} 頁（${deck.slides[matchPage].title}）：`),
                  snippet,
                )
              : null,
            el("div", { class: "deck-card-tags" }, (deck.tags ?? []).slice(0, 6).map((t) => el("span", { class: "badge slate" }, `#${t}`))),
            el(
              "div",
              { class: "deck-card-foot" },
              el("span", {}, `整理日期：${deck.date} ｜ 對象：${(deck.audience ?? []).map((a) => AUDIENCES[a] ?? a).join("、")}`),
              el("a", { class: "btn sm primary", href: deckRoute(deck.id, targetPage) }, matchPage >= 0 ? `直達第 ${targetPage} 頁 →` : "開始 10 分鐘簡報 →"),
            ),
          );
        }),
      ),
    );
  };

  const countByPillar = Object.fromEntries(PILLARS.map((p) => [p.code, state.decks.filter((d) => d.pillar === p.code).length]));
  const totalSlides = state.decks.reduce((sum, d) => sum + (d.slides?.length ?? 0), 0);
  const totalNotes = state.decks.reduce((sum, d) => sum + (d.note_count ?? 0), 0);

  const searchInput = el("input", {
    id: "q-input",
    type: "search",
    maxlength: 120,
    value: state.query,
    placeholder: "輸入任意關鍵字搜尋簡報、數據、圖表與講稿（例如：4.7 元、SPV、變壓器、250 元、客戶提案）",
    oninput: (e) => {
      state.query = e.target.value;
      refreshResults();
    },
  });

  const pillarSelect = el(
    "select",
    {
      id: "pillar-select",
      disabled: Boolean(fixedPillar),
      onchange: (e) => {
        state.pillar = e.target.value;
        refreshResults();
      },
    },
    el("option", { value: "" }, "全部 6.X AIDC 章節"),
    PILLARS.map((p) => el("option", { value: p.code }, `${p.code} ${p.name}（${countByPillar[p.code]}）`)),
  );
  pillarSelect.value = activePillar;

  const audienceSelect = el(
    "select",
    {
      id: "audience-select",
      onchange: (e) => {
        state.audience = e.target.value;
        refreshResults();
      },
    },
    el("option", { value: "" }, "全部適用對象"),
    Object.entries(AUDIENCES).map(([k, label]) => el("option", { value: k }, label)),
  );
  audienceSelect.value = state.audience;

  screen.replaceChildren(
    el(
      "div",
      { class: "page-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow" }, fixedPillar ? `${pillarInfo?.code} ${pillarInfo?.name}` : "6.X AIDC · 知識與簡報指揮中樞"),
        el("h1", { tabindex: "-1" }, fixedPillar ? `${pillarInfo?.code} ${pillarInfo?.name}` : "AIDC Business Model 總覽"),
        el(
          "p",
          { class: "intro" },
          fixedPillar
            ? pillarInfo?.desc
            : "以麥肯錫金字塔方法整理 10 分鐘完整簡報與重繪 SVG 圖解，涵蓋對內策略對齊與對外客戶提案，並預留 6.X.1–6.X.5 完整擴充框架。",
        ),
      ),
      fixedPillar ? el("a", { class: "btn", href: "#home" }, "← 返回 6.X 總覽") : null,
    ),
    !fixedPillar
      ? el(
          "div",
          { class: "metrics-bar" },
          [
            [state.decks.length, "已上架會議簡報（套）"],
            [totalSlides, "麥肯錫結構頁數（含重繪 SVG）"],
            [`${state.siteCount} 筆`, "Supabase 場址檢核建檔（6.X.4）"],
            [`${state.member.days_remaining} 天`, `目前金鑰剩餘效期（${totalNotes} 則備忘）`],
          ].map(([val, label]) => el("div", { class: "m-item" }, el("strong", {}, val), el("span", {}, label))),
        )
      : null,
    fixedPillar === "6.X.4"
      ? el(
          "div",
          { class: "site-banner" },
          el(
            "div",
            {},
            el("h2", {}, "台灣 AIDC 選址可行性「五欄紅黃綠燈檢核工作台」"),
            el("p", {}, "把併網、土地、能效（PUE）、光纖、水資源五欄標準直接串接 Supabase 雲端資料庫；任何候選場址 30 分鐘內完成初判並留存書面查證證據。"),
          ),
          el("a", { class: "btn teal", href: "#sites" }, `開啟五欄場址檢核表（${state.siteCount} 筆）→`),
        )
      : null,
    !fixedPillar
      ? el(
          "div",
          {},
          el(
            "div",
            { class: "section-title" },
            el("span", {}, "6.X AIDC 擴充架構導覽（點擊章節即時篩選會議簡報）"),
            el("a", { class: "btn sm ghost", href: "#architecture" }, "檢視完整架構說明 →"),
          ),
          el(
            "div",
            { class: "pillar-grid" },
            PILLARS.map((p) => {
              const cnt = countByPillar[p.code];
              const isSelected = state.pillar === p.code;
              return el(
                "button",
                {
                  type: "button",
                  class: `pillar-card ${cnt > 0 ? "has-decks" : ""} ${isSelected ? "selected" : ""}`,
                  onclick: () => {
                    state.pillar = state.pillar === p.code ? "" : p.code;
                    renderHome();
                  },
                },
                el(
                  "div",
                  { class: "p-top" },
                  el("span", { class: "p-code" }, p.code),
                  el("span", { class: `badge ${cnt > 0 ? "teal" : "slate"}` }, cnt > 0 ? `${cnt} 套簡報` : "預留擴充"),
                ),
                el("h3", {}, p.name),
                el("p", {}, p.desc),
              );
            }),
          ),
        )
      : null,
    el(
      "div",
      { class: "search-panel" },
      el(
        "div",
        { class: "filters-row" },
        el("label", { for: "q-input" }, "全域關鍵字檢索（涵蓋標題、數據、圖表與講稿）", searchInput),
        el("label", { for: "pillar-select" }, "6.X 架構章節", pillarSelect),
        el("label", { for: "audience-select" }, "適用對象", audienceSelect),
      ),
      el(
        "div",
        { class: "chip-row" },
        el("span", { class: "chip-label" }, "熱門關鍵字："),
        HOT_KEYWORDS.map((kw) =>
          el(
            "button",
            {
              type: "button",
              class: "chip",
              onclick: () => {
                state.query = kw;
                searchInput.value = kw;
                refreshResults();
              },
            },
            kw,
          ),
        ),
      ),
    ),
    resultMeta,
    resultsWrap,
  );

  refreshResults();
}

/* ---------- 6.X Architecture Overview Page ---------- */
function renderArchitecture() {
  exitPresentMode();
  const countByPillar = Object.fromEntries(PILLARS.map((p) => [p.code, state.decks.filter((d) => d.pillar === p.code).length]));
  screen.replaceChildren(
    el(
      "div",
      { class: "page-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow" }, "EXTENSIBLE ARCHITECTURE"),
        el("h1", { tabindex: "-1" }, "6.X AIDC 擴充式知識與會議簡報架構"),
        el("p", { class: "intro" }, "完全對應團隊內部「6.X AIDC」五層知識樹設計，所有未來會議簡報皆可直接掛載至對應章節，並自動納入全域關鍵字搜尋與 Supabase RLS 權限控管。"),
      ),
      el("a", { class: "btn", href: "#home" }, "← 返回總覽"),
    ),
    el(
      "div",
      { class: "arch-grid" },
      PILLARS.map((p) => {
        const decks = state.decks.filter((d) => d.pillar === p.code);
        return el(
          "article",
          { class: `arch-card ${decks.length ? "active" : ""}` },
          el(
            "div",
            { class: "deck-card-meta" },
            el("span", { class: "badge blue" }, p.code),
            el("span", { class: `badge ${decks.length ? "teal" : "slate"}` }, decks.length ? `已收錄 ${decks.length} 套簡報` : "預留擴充槽位"),
          ),
          el("h3", {}, p.name),
          el("p", { class: "summary" }, p.desc),
          decks.length
            ? el(
                "ul",
                { style: "margin:6px 0 0;padding-left:1.2rem;font-size:0.88rem" },
                decks.map((d) => el("li", {}, el("a", { href: deckRoute(d.id, 1) }, d.title))),
              )
            : el("p", { style: "font-size:0.83rem;color:#64748B;margin-top:4px" }, "尚未收錄會議簡報，可隨時新增並自動於首頁顯示。"),
          el("div", { style: "margin-top:auto;padding-top:10px" }, el("a", { class: "btn sm", href: `#pillar/${p.code}` }, `進入 ${p.code} 章節 →`)),
        );
      }),
    ),
    el(
      "div",
      { class: "empty-box", style: "margin-top:22px" },
      el("h3", {}, "如何擴充新增各次會議簡報？"),
      el("p", {}, "每次新增會議簡報僅需遵循 3 個標準步驟：① 依麥肯錫 SCQA 結構撰寫 600 秒（10 分鐘）繁體中文內容與重繪 SVG；② 指定對應章節代碼（6.X.1～6.X.5）儲存為 JSON；③ 由管理員執行本地發布腳本（publish-decks.ps1）寫入 Supabase「aidc_bm_decks」，網站首頁、分類統計與全域搜尋即時生效，無須重新部署前端。"),
    ),
  );
}

/* ---------- Deck Viewer (McKinsey 10-Min Presentation) ---------- */
function renderDeck(deck, notes, page, ticket) {
  const index = Math.max(0, Math.min(deck.slides.length - 1, page - 1));
  const slide = deck.slides[index];
  const elapsed = deck.slides.slice(0, index).reduce((n, s) => n + (s.seconds || 0), 0);
  const cue = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

  const notesBox = el(
    "section",
    { class: "speaker-notes", id: "speaker-notes", hidden: !state.notesOpen },
    el("h3", {}, `三段式講者備忘錄（本頁配置 ${slide.seconds} 秒 · ${cue(elapsed)}–${cue(elapsed + slide.seconds)}）`),
    el("p", {}, slide.notes),
  );

  const toggleNotesBtn = btn(
    state.notesOpen ? "隱藏講稿 (N)" : "開啟講稿 (N)",
    () => {
      state.notesOpen = !state.notesOpen;
      notesBox.hidden = !state.notesOpen;
      toggleNotesBtn.textContent = state.notesOpen ? "隱藏講稿 (N)" : "開啟講稿 (N)";
    },
    { class: "btn sm" },
  );

  const presentBtn = btn(
    state.presentMode ? "退出投影模式 (Esc)" : "進入投影模式 (F)",
    () => {
      state.presentMode = !state.presentMode;
      document.body.classList.toggle("present-mode", state.presentMode);
      presentBtn.textContent = state.presentMode ? "退出投影模式 (Esc)" : "進入投影模式 (F)";
    },
    { class: "btn sm teal" },
  );

  const jumpSelect = el(
    "select",
    {
      id: "slide-jump",
      onchange: (e) => {
        location.hash = deckRoute(deck.id, Number(e.target.value));
      },
    },
    deck.slides.map((s, i) => el("option", { value: i + 1 }, `P${i + 1}｜${s.stage} — ${s.title.slice(0, 32)}${s.title.length > 32 ? "…" : ""}`)),
  );
  jumpSelect.value = String(index + 1);

  const svgSrc =
    slide.figure && typeof slide.figure.svg === "string" && slide.figure.svg.startsWith("<svg ")
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(slide.figure.svg)}`
      : null;

  // Team Notes Panel (Supabase)
  const notesListEl = el("div", { class: "note-items" });
  const noteFeedback = el("p", { class: "form-msg", role: "status" });
  let currentNotes = [...notes];

  const renderNotesList = () => {
    if (!currentNotes.length) {
      notesListEl.replaceChildren(el("p", { style: "font-size:0.88rem;color:#64748B" }, "尚無團隊討論或客戶回饋紀錄。歡迎於上方新增第一則備忘，資料將即時同步至 Supabase。"));
      return;
    }
    notesListEl.replaceChildren(
      ...currentNotes.map((n) => {
        const canDelete = state.member.role === "admin" || n.author_key_id === state.member.id;
        return el(
          "div",
          { class: "note-row" },
          el(
            "div",
            {},
            el(
              "div",
              { class: "note-row-meta" },
              el("span", { class: `badge ${n.category === "decision" ? "teal" : n.category === "action" ? "amber" : n.category === "client_feedback" ? "blue" : "coral"}` }, NOTE_CATEGORIES[n.category] ?? n.category),
              n.slide_no ? el("a", { href: deckRoute(deck.id, n.slide_no) }, `第 ${n.slide_no} 頁`) : el("span", {}, "全份簡報"),
              el("span", {}, `記錄人：${n.author_label}`),
              el("span", {}, formatDateTime(n.created_at)),
            ),
            el("p", {}, n.content),
          ),
          canDelete
            ? btn("刪除", async () => {
                if (!window.confirm("確定刪除此則備忘？")) return;
                try {
                  await api("notes.delete", { id: n.id });
                  currentNotes = currentNotes.filter((item) => item.id !== n.id);
                  renderNotesList();
                  noteFeedback.textContent = "已刪除備忘。";
                } catch {
                  noteFeedback.textContent = "刪除失敗，請重試。";
                }
              }, { class: "btn sm danger" })
            : null,
        );
      }),
    );
  };

  const noteCat = el(
    "select",
    { id: "note-cat" },
    Object.entries(NOTE_CATEGORIES).map(([k, v]) => el("option", { value: k }, v)),
  );
  const noteSlide = el(
    "select",
    { id: "note-slide" },
    el("option", { value: "" }, "全份簡報"),
    deck.slides.map((_, i) => el("option", { value: i + 1 }, `第 ${i + 1} 頁`)),
  );
  noteSlide.value = String(index + 1);
  const noteText = el("input", {
    id: "note-text",
    type: "text",
    maxlength: 1000,
    required: true,
    placeholder: "記錄會議決議、待辦分工、客戶提問或 LCOE 補充需求…",
  });

  const noteForm = el(
    "form",
    {
      class: "note-form",
      onsubmit: async (e) => {
        e.preventDefault();
        const text = noteText.value.trim();
        if (!text) return;
        noteFeedback.textContent = "正在同步至 Supabase…";
        try {
          const { note } = await api("notes.create", {
            deck_id: deck.id,
            slide_no: noteSlide.value ? Number(noteSlide.value) : null,
            category: noteCat.value,
            content: text,
          });
          if (ticket !== navTicket) return;
          currentNotes = [note, ...currentNotes];
          noteText.value = "";
          renderNotesList();
          noteFeedback.textContent = "已成功寫入 Supabase 團隊備忘。";
        } catch (err) {
          if (err.status === 401) clearSession("金鑰已失效，請重新登入。");
          else noteFeedback.textContent = "寫入失敗，請確認內容後重試。";
        }
      },
    },
    el("label", { for: "note-cat" }, "分類", noteCat),
    el("label", { for: "note-slide" }, "對應頁碼", noteSlide),
    el("label", { for: "note-text" }, "討論／客戶回饋內容", noteText),
    el("button", { type: "submit", class: "btn primary" }, "新增紀錄"),
  );

  renderNotesList();

  screen.replaceChildren(
    el(
      "div",
      { class: "deck-nav-bar" },
      el(
        "div",
        { class: "deck-breadcrumb" },
        el("a", { href: "#home" }, "← 返回總覽"),
        el("span", {}, "/"),
        el("a", { href: `#pillar/${deck.pillar}` }, `${deck.pillar} ${deck.pillar_name}`),
        el("span", {}, "/"),
        el("strong", {}, deck.title),
      ),
      el("div", { class: "deck-tools" }, toggleNotesBtn, presentBtn, btn("列印 / PDF", () => window.print(), { class: "btn sm" })),
    ),
    el(
      "article",
      { class: "slide-stage" },
      el(
        "div",
        { class: "slide-meta-top" },
        el("span", { class: "eyebrow", style: "margin:0" }, `${slide.stage}　·　${cue(elapsed)}–${cue(elapsed + slide.seconds)} / 10:00`),
        el("div", { class: "deck-card-meta" }, (slide.badges ?? []).map((b) => el("span", { class: "badge blue" }, b))),
      ),
      el("h1", { tabindex: "-1" }, slide.title),
      el("p", { class: "slide-lead" }, slide.lead),
      slide.metrics?.length
        ? el(
            "div",
            { class: "kpi-strip" },
            slide.metrics.map((m) =>
              el("div", { class: `kpi-box ${m.tone ?? "blue"}` }, el("strong", {}, m.value), el("span", {}, m.label)),
            ),
          )
        : null,
      svgSrc
        ? el(
            "figure",
            { class: "figure-wrap" },
            el("img", {
              src: svgSrc,
              alt: slide.figure.alt,
              title: "點擊放大檢視高解析 SVG 圖表",
              onclick: () => openZoomModal(svgSrc, slide.figure.caption || slide.figure.alt),
            }),
            el(
              "figcaption",
              {},
              el("span", {}, slide.figure.caption),
              el("span", { style: "color:#1968AD;font-weight:700" }, "點擊圖片可全螢幕放大"),
            ),
          )
        : null,
      el(
        "div",
        { class: "points-grid" },
        slide.points.map(([head, desc]) => el("div", { class: "point-card" }, el("h3", {}, head), el("p", {}, desc))),
      ),
      slide.callout
        ? el(
            "aside",
            { class: "callout-box" },
            el("div", { class: "c-label" }, slide.callout.label),
            el("div", { class: "c-title" }, slide.callout.title),
            el("div", { class: "c-body" }, slide.callout.body),
          )
        : null,
      el(
        "div",
        { class: "slide-foot" },
        el("span", {}, `第 ${index + 1} 頁 ／ 共 ${deck.slides.length} 頁（支援鍵盤 ← → 翻頁、N 講稿、F 投影）`),
        el("progress", { value: index + 1, max: deck.slides.length, "aria-label": "簡報進度" }),
      ),
    ),
    el(
      "div",
      { class: "deck-controls" },
      btn("← 上一頁", () => { location.hash = deckRoute(deck.id, index); }, { disabled: index === 0 }),
      el("label", { for: "slide-jump" }, "快速跳頁", jumpSelect),
      btn("下一頁 →", () => { location.hash = deckRoute(deck.id, index + 2); }, { disabled: index === deck.slides.length - 1, class: "btn primary" }),
    ),
    notesBox,
    el(
      "details",
      { class: "source-box", open: true },
      el("summary", {}, "本頁資料來源與口徑標註（嚴格區分公開事實與規劃假設）"),
      el(
        "ul",
        {},
        (slide.refs ?? []).map((refIdx) => {
          const src = deck.sources?.[refIdx];
          if (!src) return null;
          let safeHref = null;
          if (src.url) {
            try {
              const u = new URL(src.url);
              if (u.protocol === "https:") safeHref = u.href;
            } catch {}
          }
          return el(
            "li",
            {},
            safeHref
              ? el("a", { href: safeHref, target: "_blank", rel: "noopener noreferrer" }, src.label)
              : src.label,
            ` · ${src.date}`,
            src.scope ? `（${src.scope}）` : "",
          );
        }),
      ),
    ),
    el(
      "section",
      { class: "notes-panel" },
      el("h3", { style: "font-family:var(--heading);color:var(--navy);font-size:1.15rem" }, "Supabase 團隊討論與客戶回饋紀錄"),
      el("p", { style: "font-size:0.86rem;color:var(--muted);margin-top:4px" }, "團隊成員登入後可即時記錄會議決議、待辦事項或客戶簡報現場回饋，自動儲存於 Supabase 資料庫。"),
      noteForm,
      noteFeedback,
      notesListEl,
    ),
  );
}

/* ---------- Cross-Deck Team Notes Overview ---------- */
async function renderAllNotes(ticket) {
  exitPresentMode();
  const { notes } = await api("notes.list");
  if (ticket !== navTicket) return;
  const deckMap = Object.fromEntries(state.decks.map((d) => [d.id, d]));

  screen.replaceChildren(
    el(
      "div",
      { class: "page-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow" }, "SUPABASE COLLABORATION"),
        el("h1", { tabindex: "-1" }, "跨簡報團隊討論與客戶回饋彙整"),
        el("p", { class: "intro" }, "彙整團隊在各場簡報留下的決議、待辦行動與客戶回饋；可點擊對應簡報頁碼直接回溯脈絡。"),
      ),
      el("a", { class: "btn", href: "#home" }, "← 返回總覽"),
    ),
    notes.length
      ? el(
          "div",
          { class: "note-items" },
          notes.map((n) => {
            const dk = deckMap[n.deck_id];
            return el(
              "div",
              { class: "note-row" },
              el(
                "div",
                {},
                el(
                  "div",
                  { class: "note-row-meta" },
                  el("span", { class: "badge teal" }, NOTE_CATEGORIES[n.category] ?? n.category),
                  dk
                    ? el("a", { href: deckRoute(dk.id, n.slide_no || 1) }, `${dk.title}${n.slide_no ? ` · 第 ${n.slide_no} 頁` : ""}`)
                    : el("span", {}, n.deck_id),
                  el("span", {}, `記錄人：${n.author_label}`),
                  el("span", {}, formatDateTime(n.created_at)),
                ),
                el("p", {}, n.content),
              ),
            );
          }),
        )
      : el(
          "div",
          { class: "empty-box" },
          el("h3", {}, "目前尚無團隊備忘紀錄"),
          el("p", {}, "請進入任一套 10 分鐘簡報頁面，於下方「團隊討論與客戶回饋紀錄」新增第一則備忘。"),
        ),
  );
}

/* ---------- 6.X.4 Site Feasibility 5-Column Workbench (Supabase) ---------- */
async function renderSites(ticket) {
  exitPresentMode();
  const { sites } = await api("sites.list");
  if (ticket !== navTicket || !state.key) return;

  let currentSites = [...(sites ?? [])];
  state.siteCount = currentSites.length;
  let filterRegion = "";
  let filterVerdict = "";
  let editingId = null;

  const feedback = el("p", { class: "form-msg", role: "status" });
  const metricsWrap = el("div", { class: "metrics-bar" });
  const listWrap = el("div", { class: "site-cards" });

  // Form inputs
  const nameInput = el("input", { id: "s-name", maxlength: 120, required: true, placeholder: "例如：桃園大潭工業區 A 地塊（18 MW）" });
  const regionSelect = el(
    "select",
    { id: "s-region" },
    Object.entries(SITE_REGIONS).map(([k, v]) => el("option", { value: k }, v)),
  );
  const mwInput = el("input", { id: "s-mw", type: "number", step: "0.5", min: "0.5", max: "2000", placeholder: "例如：20" });
  const voltInput = el("input", { id: "s-volt", maxlength: 40, placeholder: "例如：161kV / 69kV / 待查", value: "待查" });
  const pueInput = el("input", { id: "s-pue", type: "number", step: "0.01", min: "1.00", max: "3.00", placeholder: "例如：1.35" });
  const verdictSelect = el(
    "select",
    { id: "s-verdict" },
    Object.entries(SITE_VERDICTS).map(([k, v]) => el("option", { value: k }, v.label)),
  );
  const summaryInput = el("input", { id: "s-summary", maxlength: 600, placeholder: "整體初判重點、下一步補件窗口或客戶商務備註…" });

  const colControls = Object.fromEntries(
    SITE_COLUMNS.map((col) => {
      const statusSel = el(
        "select",
        { id: `s-${col.key}-st` },
        Object.entries(SITE_STATUSES).map(([k, v]) => el("option", { value: k }, v.label)),
      );
      statusSel.value = "tbd";
      const noteInp = el("textarea", {
        id: `s-${col.key}-note`,
        maxlength: 300,
        rows: 2,
        placeholder: `填寫${col.label}查證依據或待補項目…`,
      });
      return [col.key, { statusSel, noteInp }];
    }),
  );

  const formHeading = el("h3", { style: "font-family:var(--heading);color:var(--navy);font-size:1.18rem" }, "新增候選場址五欄紅黃綠燈初判（30 分鐘快速檢核）");
  const submitBtn = el("button", { type: "submit", class: "btn primary" }, "儲存至 Supabase");
  const cancelEditBtn = btn(
    "取消編輯",
    () => resetForm(),
    { class: "btn ghost", hidden: true },
  );

  function resetForm() {
    editingId = null;
    formHeading.textContent = "新增候選場址五欄紅黃綠燈初判（30 分鐘快速檢核）";
    submitBtn.textContent = "儲存至 Supabase";
    cancelEditBtn.hidden = true;
    nameInput.value = "";
    regionSelect.value = "north_2km";
    mwInput.value = "";
    voltInput.value = "待查";
    pueInput.value = "";
    verdictSelect.value = "conditional";
    summaryInput.value = "";
    for (const col of SITE_COLUMNS) {
      colControls[col.key].statusSel.value = "tbd";
      colControls[col.key].noteInp.value = "";
    }
  }

  function loadForEdit(site) {
    editingId = site.id;
    formHeading.textContent = `編輯場址檢核：${site.site_name}`;
    submitBtn.textContent = "更新至 Supabase";
    cancelEditBtn.hidden = false;
    nameInput.value = site.site_name ?? "";
    regionSelect.value = site.region ?? "north_2km";
    mwInput.value = site.target_mw ?? "";
    voltInput.value = site.voltage_kv ?? "待查";
    pueInput.value = site.pue_target ?? "";
    verdictSelect.value = site.verdict ?? "conditional";
    summaryInput.value = site.summary_note ?? "";
    for (const col of SITE_COLUMNS) {
      colControls[col.key].statusSel.value = site[`${col.key}_status`] ?? "tbd";
      colControls[col.key].noteInp.value = site[`${col.key}_note`] ?? "";
    }
    formCard.scrollIntoView({ behavior: "smooth", block: "start" });
    nameInput.focus();
  }

  const formEl = el(
    "form",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        const payload = {
          site_name: nameInput.value.trim(),
          region: regionSelect.value,
          target_mw: mwInput.value === "" ? null : Number(mwInput.value),
          voltage_kv: voltInput.value.trim() || "待查",
          pue_target: pueInput.value === "" ? null : Number(pueInput.value),
          verdict: verdictSelect.value,
          summary_note: summaryInput.value.trim(),
        };
        for (const col of SITE_COLUMNS) {
          payload[`${col.key}_status`] = colControls[col.key].statusSel.value;
          payload[`${col.key}_note`] = colControls[col.key].noteInp.value.trim();
        }
        if (!payload.site_name) return;

        submitBtn.disabled = true;
        feedback.textContent = editingId ? "正在更新場址檢核至 Supabase…" : "正在寫入場址檢核至 Supabase…";
        try {
          if (editingId) {
            const { site } = await api("sites.update", { id: editingId, ...payload });
            if (ticket !== navTicket) return;
            currentSites = currentSites.map((s) => (s.id === site.id ? site : s));
            feedback.textContent = `已更新「${site.site_name}」五欄檢核紀錄。`;
          } else {
            const { site } = await api("sites.create", payload);
            if (ticket !== navTicket) return;
            currentSites = [site, ...currentSites];
            state.siteCount = currentSites.length;
            feedback.textContent = `已新增「${site.site_name}」至 Supabase 場址檢核庫。`;
          }
          resetForm();
          paintSites();
        } catch (err) {
          if (err.status === 401) clearSession("金鑰已失效，請重新登入。");
          else feedback.textContent = "儲存失敗，請檢查欄位數值（MW 須 > 0、PUE 介於 1.0–3.0）後重試。";
        } finally {
          submitBtn.disabled = false;
        }
      },
    },
    el(
      "div",
      { class: "site-form-grid" },
      el("label", { for: "s-name", style: "grid-column:span 2" }, "場址名稱／代號 *", nameInput),
      el("label", { for: "s-region" }, "台灣電網區位", regionSelect),
      el("label", { for: "s-verdict" }, "綜合初判結論", verdictSelect),
      el("label", { for: "s-mw" }, "目標規模（MW）", mwInput),
      el("label", { for: "s-volt" }, "既有／接入電壓等級", voltInput),
      el("label", { for: "s-pue" }, "設計 PUE 目標（雲≤1.3／代管≤1.4）", pueInput),
      el("label", { for: "s-summary" }, "綜合評語與下一步", summaryInput),
    ),
    el(
      "div",
      { class: "site-cols-input" },
      SITE_COLUMNS.map((col) =>
        el(
          "div",
          { class: "site-col-editor" },
          el("label", { for: `s-${col.key}-st` }, col.label, colControls[col.key].statusSel),
          el("small", {}, col.hint),
          colControls[col.key].noteInp,
        ),
      ),
    ),
    el("div", { class: "row-actions", style: "margin-top:14px;align-items:center" }, submitBtn, cancelEditBtn),
  );

  const formCard = el(
    "section",
    { class: "site-form-card" },
    formHeading,
    el("p", { style: "font-size:0.86rem;color:var(--muted);margin-top:4px" }, "依據 6.X.4 台灣在地化權重（併網 6／土地 2／能效 PUE 閘門／光纖 2／水資源 1），未取得書面文件之欄位請維持「待查」。"),
    formEl,
    feedback,
  );

  const regionFilter = el(
    "select",
    {
      id: "sf-region",
      onchange: (e) => {
        filterRegion = e.target.value;
        paintSites();
      },
    },
    el("option", { value: "" }, "全部台灣電網區位"),
    Object.entries(SITE_REGIONS).map(([k, v]) => el("option", { value: k }, v)),
  );

  const verdictFilter = el(
    "select",
    {
      id: "sf-verdict",
      onchange: (e) => {
        filterVerdict = e.target.value;
        paintSites();
      },
    },
    el("option", { value: "" }, "全部初判結論"),
    Object.entries(SITE_VERDICTS).map(([k, v]) => el("option", { value: k }, v.label)),
  );

  function paintSites() {
    const goCount = currentSites.filter((s) => s.verdict === "go").length;
    const condCount = currentSites.filter((s) => s.verdict === "conditional").length;
    const holdCount = currentSites.filter((s) => s.verdict === "hold").length;

    metricsWrap.replaceChildren(
      ...[
        [currentSites.length, "已建檔候選與參照場址（筆）"],
        [goCount, "可進下一階段（綠燈優先）"],
        [condCount, "待補資料／條件推進"],
        [holdCount, "暫緩／需重大補強"],
      ].map(([v, l]) => el("div", { class: "m-item" }, el("strong", {}, v), el("span", {}, l))),
    );

    const filtered = currentSites.filter(
      (s) => (!filterRegion || s.region === filterRegion) && (!filterVerdict || s.verdict === filterVerdict),
    );

    if (!filtered.length) {
      listWrap.replaceChildren(
        el("div", { class: "empty-box" }, el("h3", {}, "查無符合篩選條件的場址"), el("p", {}, "請切換區位或初判條件，或於上方表單新增候選場址。")),
      );
      return;
    }

    listWrap.replaceChildren(
      ...filtered.map((site) => {
        const verdictInfo = SITE_VERDICTS[site.verdict] ?? { label: site.verdict, badge: "slate" };
        const readiness = calcSiteReadiness(site);
        const canModify = state.member.role === "admin" || site.created_by_key_id === state.member.id;

        return el(
          "article",
          { class: `site-card verdict-${site.verdict}` },
          el(
            "div",
            { class: "site-card-head" },
            el(
              "div",
              {},
              el(
                "div",
                { class: "deck-card-meta", style: "margin-bottom:6px" },
                el("span", { class: `badge ${verdictInfo.badge}` }, verdictInfo.label),
                el("span", { class: "badge blue" }, SITE_REGIONS[site.region] ?? site.region),
                site.is_template ? el("span", { class: "badge slate" }, "6.X.4 盤點範本") : el("span", { class: "badge teal" }, "專案建檔"),
                readiness.redCount > 0 ? el("span", { class: "badge coral" }, `${readiness.redCount} 項紅燈`) : null,
                readiness.pct !== null
                  ? el("span", { class: "badge slate" }, `已查核加權準備度 ${readiness.pct}%（證據覆蓋 ${readiness.coveragePct}%）`)
                  : el("span", { class: "badge slate" }, "尚無已查核欄位"),
              ),
              el("h3", {}, site.site_name),
              el(
                "div",
                { class: "site-specs" },
                el("span", {}, `目標規模：${site.target_mw != null ? `${site.target_mw} MW` : "待定"}`),
                el("span", {}, `｜電壓等級：${site.voltage_kv || "待查"}`),
                el("span", {}, `｜PUE 目標：${site.pue_target != null ? site.pue_target : "待定"}`),
              ),
            ),
            canModify
              ? el(
                  "div",
                  { class: "row-actions" },
                  btn("編輯", () => loadForEdit(site), { class: "btn sm" }),
                  btn(
                    "刪除",
                    async () => {
                      if (!window.confirm(`確定刪除場址「${site.site_name}」嗎？`)) return;
                      try {
                        await api("sites.delete", { id: site.id });
                        currentSites = currentSites.filter((item) => item.id !== site.id);
                        state.siteCount = currentSites.length;
                        if (editingId === site.id) resetForm();
                        paintSites();
                        feedback.textContent = `已刪除「${site.site_name}」。`;
                      } catch {
                        feedback.textContent = "刪除失敗，請重試。";
                      }
                    },
                    { class: "btn sm danger" },
                  ),
                )
              : null,
          ),
          el(
            "div",
            { class: "site-five-grid" },
            SITE_COLUMNS.map((col) => {
              const st = site[`${col.key}_status`] || "tbd";
              const stInfo = SITE_STATUSES[st] ?? SITE_STATUSES.tbd;
              const note = site[`${col.key}_note`] || "尚無備註（待補書面證據）";
              return el(
                "div",
                { class: `site-pillar-cell st-${st}` },
                el(
                  "div",
                  { class: "cell-top" },
                  el("span", { class: "cell-name" }, col.label),
                  el("span", { class: `badge ${stInfo.badge}` }, stInfo.short),
                ),
                el("p", {}, note),
              );
            }),
          ),
          el(
            "div",
            { class: "site-summary-bar" },
            el("span", {}, site.summary_note || "—"),
            el("span", {}, `建檔人：${site.owner_label} ｜ 更新：${formatDateTime(site.updated_at)}`),
          ),
        );
      }),
    );
  }

  screen.replaceChildren(
    el(
      "div",
      { class: "page-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow" }, "6.X.4 FEASIBILITY WORKBENCH · SUPABASE SYNC"),
        el("h1", { tabindex: "-1" }, "台灣 AIDC 選址可行性「五欄紅黃綠燈檢核表」"),
        el("p", { class: "intro" }, "對應 6.X.4 知識庫高優先級工具：以併網（權重 6）、土地（2）、能效 PUE 閘門、光纖（2）、水資源（1）五欄標準，30 分鐘內完成場址初判並同步保存於 Supabase。"),
      ),
      el(
        "div",
        { class: "row-actions" },
        el("a", { class: "btn", href: "#pillar/6.X.4" }, "← 返回 6.X.4 簡報"),
        btn("列印 / PDF", () => window.print(), { class: "btn teal" }),
      ),
    ),
    metricsWrap,
    formCard,
    el(
      "div",
      { class: "search-panel", style: "margin-bottom:14px" },
      el(
        "div",
        { class: "filters-row", style: "grid-template-columns:1fr 1fr" },
        el("label", { for: "sf-region" }, "依台灣電網區位篩選", regionFilter),
        el("label", { for: "sf-verdict" }, "依綜合初判篩選", verdictFilter),
      ),
    ),
    listWrap,
  );

  paintSites();
}

/* ---------- Admin 60-Day Key Management Console ---------- */
async function renderKeys(ticket) {
  exitPresentMode();
  const { keys, logs } = await api("keys.list");
  if (ticket !== navTicket || !state.key) return;

  const feedback = el("p", { class: "form-msg", role: "status" });
  const receipt = el("div", { class: "receipt-box", hidden: true });
  const tableWrap = el("div", { class: "table-card" });
  const logWrap = el("div", { class: "table-card" });

  const labelInput = el("input", { id: "k-label", maxlength: 80, required: true, placeholder: "例如：業務開發團隊、財務評估小組" });
  const audSelect = el(
    "select",
    { id: "k-aud" },
    Object.entries(KEY_AUDIENCES).map(([v, t]) => el("option", { value: v }, t)),
  );
  const roleSelect = el(
    "select",
    { id: "k-role" },
    el("option", { value: "reader" }, "團隊閱讀者（可閱讀＋記備忘）"),
    el("option", { value: "admin" }, "管理員（含金鑰簽發與換發）"),
  );

  const eventLabel = {
    login: "金鑰登入",
    key_issue: "簽發 60 天金鑰",
    key_rotate: "換發 60 天金鑰",
    key_revoke: "撤銷金鑰",
    note_create: "新增團隊備忘",
    note_delete: "刪除團隊備忘",
    site_create: "新增場址檢核",
    site_update: "更新場址檢核",
    site_delete: "刪除場址檢核",
  };

  function paintTables(keyRows, logRows) {
    tableWrap.replaceChildren(
      el(
        "table",
        { class: "data-table", "aria-label": "存取金鑰清單" },
        el(
          "thead",
          {},
          el("tr", {}, ["金鑰名稱", "對象／權限", "狀態與 60 天倒數", "到期日（台北）", "最近使用", "操作"].map((h) => el("th", {}, h))),
        ),
        el(
          "tbody",
          {},
          keyRows.map((k) => {
            const isCurrent = k.id === state.member.id;
            const expired = new Date(k.expires_at) <= new Date();
            const statusBadge = k.revoked_at
              ? el("span", { class: "badge slate" }, "已撤銷")
              : expired
                ? el("span", { class: "badge coral" }, "已超過 60 天到期")
                : k.days_remaining <= 14
                  ? el("span", { class: "badge amber" }, `即將到期（剩 ${k.days_remaining} 天）`)
                  : el("span", { class: "badge teal" }, `有效（剩 ${k.days_remaining} 天）`);
            return el(
              "tr",
              {},
              el("td", {}, el("strong", {}, k.label), isCurrent ? el("span", { class: "badge blue", style: "margin-left:6px" }, "目前使用") : null),
              el("td", {}, `${KEY_AUDIENCES[k.audience] ?? k.audience} · ${k.role === "admin" ? "管理員" : "閱讀者"}`),
              el("td", {}, statusBadge),
              el("td", {}, formatDateTime(k.expires_at)),
              el("td", {}, formatDateTime(k.last_used_at)),
              el(
                "td",
                {},
                k.revoked_at
                  ? el("span", { style: "color:#64748B;font-size:0.82rem" }, `撤銷於 ${formatDateTime(k.revoked_at)}`)
                  : el(
                      "div",
                      { class: "row-actions" },
                      btn("換發 60 天", () => mutateKey("rotate", { id: k.id }, k.label), { class: "btn sm" }),
                      !isCurrent ? btn("撤銷", () => mutateKey("revoke", { id: k.id }, k.label), { class: "btn sm danger" }) : null,
                    ),
              ),
            );
          }),
        ),
      ),
    );

    logWrap.replaceChildren(
      el(
        "table",
        { class: "data-table", "aria-label": "安全稽核紀錄" },
        el("thead", {}, el("tr", {}, ["時間（台北）", "操作者", "事件類型", "對象／摘要"].map((h) => el("th", {}, h)))),
        el(
          "tbody",
          {},
          (logRows ?? []).map((r) =>
            el("tr", {}, el("td", {}, formatDateTime(r.created_at)), el("td", {}, r.actor_label), el("td", {}, eventLabel[r.event_type] ?? r.event_type), el("td", {}, r.target_label ?? "—")),
          ),
        ),
      ),
    );
  }

  async function mutateKey(op, data, name = "") {
    if (op !== "issue" && !window.confirm(`確定要${op === "rotate" ? "換發（舊鑰立即失效並重算 60 天）" : "撤銷"}「${name}」金鑰嗎？`)) return;
    feedback.textContent = "正在執行原子金鑰異動…";
    receipt.replaceChildren();
    receipt.hidden = true;
    const controls = [...screen.querySelectorAll("button, input, select")];
    controls.forEach((c) => { c.disabled = true; });
    try {
      const res = await api(`keys.${op}`, data);
      if (ticket !== navTicket) return;
      if (res.key) {
        const field = el("input", { type: "text", readonly: true, autocomplete: "off", value: res.key, "aria-label": "新簽發金鑰" });
        receipt.replaceChildren(
          el("strong", { style: "color:#065F46" }, "⚠ 新 60 天金鑰僅顯示這一次，資料庫僅保存 SHA-256 雜湊，請立即複製並安全交付："),
          el(
            "div",
            { class: "login-row", style: "margin-top:10px" },
            field,
            btn("複製金鑰", async () => {
              try {
                await navigator.clipboard.writeText(field.value);
                feedback.textContent = "已複製新金鑰至剪貼簿。";
              } catch {
                field.select();
                feedback.textContent = "請手動複製反白之金鑰。";
              }
            }, { class: "btn teal" }),
            btn("清除顯示", () => {
              receipt.replaceChildren();
              receipt.hidden = true;
            }, { class: "btn" }),
          ),
        );
        receipt.hidden = false;
      }
      if (res.self && res.key) {
        state.key = res.key;
        const { member } = await api("session");
        state.member = member;
        updateValidityUI(member);
      }
      if (op === "issue") labelInput.value = "";
      feedback.textContent = op === "revoke" ? "金鑰已立即撤銷。" : "新金鑰已簽發，自此刻起有效 60 天。";
      const next = await api("keys.list");
      if (ticket === navTicket) paintTables(next.keys, next.logs);
    } catch (err) {
      if (err.status === 401) clearSession("金鑰已失效，請使用新金鑰登入。");
      else feedback.textContent = "操作未完成，請重新整理清單確認狀態。";
    } finally {
      controls.forEach((c) => { c.disabled = false; });
    }
  }

  const activeKeys = keys.filter((k) => !k.revoked_at && new Date(k.expires_at) > new Date());
  const expiringSoon = activeKeys.filter((k) => k.days_remaining <= 14);

  const issueForm = el(
    "form",
    {
      class: "key-form-grid",
      onsubmit: (e) => {
        e.preventDefault();
        mutateKey("issue", { label: labelInput.value, audience: audSelect.value, role: roleSelect.value });
      },
    },
    el("label", { for: "k-label" }, "金鑰名稱（用於辨識持有人或小組）", labelInput),
    el("label", { for: "k-aud" }, "使用對象", audSelect),
    el("label", { for: "k-role" }, "權限角色", roleSelect),
    el("button", { type: "submit", class: "btn primary" }, "簽發 60 天金鑰"),
  );

  screen.replaceChildren(
    el(
      "div",
      { class: "page-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow" }, "SECURITY & 60-DAY ROTATION"),
        el("h1", { tabindex: "-1" }, "金鑰管理與 60 天輪替控制台"),
        el("p", { class: "intro" }, "每一把金鑰皆受 PostgreSQL 資料庫層強制限制最高 60 天（1,440 小時）效期；換發時採交易鎖定，立即撤銷舊金鑰並重新計算 60 天。"),
      ),
      el("a", { class: "btn", href: "#home" }, "← 返回總覽"),
    ),
    el(
      "div",
      { class: "metrics-bar" },
      [
        [activeKeys.length, "目前有效金鑰（把）"],
        [expiringSoon.length, "14 天內即將到期警示"],
        ["60 天", "資料庫強制最高效期上限"],
        [(logs ?? []).length, "近期安全稽核事件"],
      ].map(([v, l]) => el("div", { class: "m-item" }, el("strong", {}, v), el("span", {}, l))),
    ),
    el("h2", { class: "section-title" }, "簽發新金鑰"),
    issueForm,
    feedback,
    receipt,
    el("h2", { class: "section-title" }, "所有金鑰狀態與 60 天到期追蹤"),
    tableWrap,
    el("h2", { class: "section-title" }, "近期登入與金鑰異動稽核紀錄"),
    logWrap,
  );

  paintTables(keys, logs);
}

/* ---------- Router ---------- */
async function render() {
  if (!state.key) return;
  const ticket = ++navTicket;
  const activeKey = state.key;
  const hash = location.hash.slice(1) || "home";

  const deckMatch = hash.match(/^deck\/([a-z0-9-]{3,64})(?:\/(\d+))?$/);
  const currentDeckPillar = deckMatch ? state.decks.find((d) => d.id === deckMatch[1])?.pillar : "";

  for (const a of nav.querySelectorAll("a")) {
    const h = a.getAttribute("href").slice(1);
    const active =
      (h === "home" && (hash === "home" || hash === "")) ||
      (h === hash) ||
      (currentDeckPillar && h === `pillar/${currentDeckPillar}`);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }

  try {
    if (hash === "keys") {
      if (state.member.role !== "admin") {
        screen.replaceChildren(el("div", { class: "empty-box" }, el("h3", {}, "權限不足"), el("p", {}, "金鑰管理頁僅限管理員存取。")));
        return;
      }
      screen.replaceChildren(el("div", { class: "empty-box" }, el("p", {}, "正在載入金鑰與稽核紀錄…")));
      await renderKeys(ticket);
    } else if (hash === "sites") {
      screen.replaceChildren(el("div", { class: "empty-box" }, el("p", {}, "正在從 Supabase 載入台灣 AIDC 場址五欄檢核表…")));
      await renderSites(ticket);
    } else if (hash === "architecture") {
      renderArchitecture();
    } else if (hash === "notes") {
      screen.replaceChildren(el("div", { class: "empty-box" }, el("p", {}, "正在載入團隊備忘彙整…")));
      await renderAllNotes(ticket);
    } else if (hash.startsWith("pillar/")) {
      const code = decodeURIComponent(hash.slice(7));
      if (PILLARS.some((p) => p.code === code)) renderHome(code);
      else renderHome();
    } else {
      const match = hash.match(/^deck\/([a-z0-9-]{3,64})(?:\/(\d+))?$/);
      if (match) {
        screen.replaceChildren(el("div", { class: "empty-box" }, el("p", {}, "正在從 Supabase 載入麥肯錫簡報與重繪 SVG…")));
        const { deck, notes } = await api("deck", { id: match[1] });
        if (ticket !== navTicket) return;
        renderDeck(deck, notes ?? [], Number(match[2]) || 1, ticket);
      } else {
        renderHome();
      }
    }
    if (ticket === navTicket) screen.querySelector("h1")?.focus();
  } catch (err) {
    if (ticket !== navTicket || state.key !== activeKey) return;
    if (err.status === 401) clearSession("金鑰已失效，請重新登入。");
    else screen.replaceChildren(el("div", { class: "empty-box" }, el("h3", {}, "載入發生錯誤"), el("p", {}, err.status === 404 ? "找不到指定的簡報。" : "暫時無法連線，請稍後重試。")));
  }
}

/* ---------- Keyboard Shortcuts ---------- */
document.addEventListener("keydown", (e) => {
  if (!state.key || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "Escape" && state.presentMode) {
    exitPresentMode();
    return;
  }
  if (e.target.closest("input, select, textarea, button, a")) return;

  const match = location.hash.match(/^#deck\/([a-z0-9-]+)\/(\d+)$/);
  if (!match) return;
  const deck = state.decks.find((d) => d.id === match[1]);
  if (!deck) return;
  const current = Number(match[2]);

  if (e.key === "ArrowRight" && current < deck.slides.length) {
    location.hash = deckRoute(deck.id, current + 1);
  } else if (e.key === "ArrowLeft" && current > 1) {
    location.hash = deckRoute(deck.id, current - 1);
  } else if (e.key.toLowerCase() === "n") {
    const notesEl = document.querySelector("#speaker-notes");
    if (notesEl) {
      state.notesOpen = !state.notesOpen;
      notesEl.hidden = !state.notesOpen;
    }
  } else if (e.key.toLowerCase() === "f") {
    state.presentMode = !state.presentMode;
    document.body.classList.toggle("present-mode", state.presentMode);
  }
});

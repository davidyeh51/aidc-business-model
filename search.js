const normalize = (value) =>
  String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");

export const PILLARS = [
  {
    code: "6.X.1",
    name: "台灣市場趨勢",
    desc: "全球算力需求、台灣南北電力分布、核供漏斗與東南亞外溢趨勢。",
    planned: true,
  },
  {
    code: "6.X.2",
    name: "政策法規",
    desc: "能源開發評估準則、PUE 門檻、5 MW 管制動態、促參 BOO 與資金法規。",
    planned: true,
  },
  {
    code: "6.X.3",
    name: "商業模式",
    desc: "四大市場實戰模式、需求方五項成案紅線、4.7 元／度門檻、價值堆疊與 SPV 能源樞紐。",
    planned: false,
  },
  {
    code: "6.X.4",
    name: "可行性評估",
    desc: "BNEF 五大支柱在地化、台灣 3GW 核供漏斗真相、大潭／協和 2 公里鬆綁、PUE 法規與五欄紅黃綠燈場址檢核表。",
    planned: false,
  },
  {
    code: "6.X.5",
    name: "電力系統架構",
    desc: "800 VDC 白區／灰區架構、On-site Power（SOFC／燃氣）、BESS 雙層儲能與模組化交付。",
    planned: true,
  },
];

export const AUDIENCES = {
  personal: "自己",
  team: "團隊成員",
  client: "對外客戶／夥伴簡報",
};

export const KEY_AUDIENCES = {
  personal: "自己",
  team: "團隊成員",
};

export const KIND_LABELS = {
  strategy: "內部策略完整版",
  client_pitch: "客戶提案版",
  meeting: "會議簡報",
  research: "專題研究",
};

export const NOTE_CATEGORIES = {
  decision: "會議決議",
  action: "待辦行動",
  client_feedback: "客戶回饋",
  question: "待釐清問題",
};

export const HOT_KEYWORDS = [
  "4.7 元",
  "SPV",
  "選址",
  "五大支柱",
  "3,033MW",
  "大潭",
  "PUE",
  "五欄檢核表",
  "東南亞",
  "用電大戶",
  "客戶提案",
];

export const SITE_REGIONS = {
  north_2km: "北部（大潭／協和 2 公里內）",
  north_other: "桃園以北（非 2 公里管制區）",
  central: "中部（中科／彰濱等）",
  south: "南部（南科／高雄亞灣等）",
  east_island: "東部／離島",
};

export const SITE_STATUSES = {
  green: { label: "綠燈｜條件到位", short: "綠燈", badge: "teal", score: 1.0 },
  yellow: { label: "黃燈｜需工程／法規補強", short: "黃燈", badge: "amber", score: 0.5 },
  red: { label: "紅燈｜觸及硬門檻", short: "紅燈", badge: "coral", score: 0.0 },
  tbd: { label: "待查｜尚無書面證據", short: "待查", badge: "slate", score: null },
};

export const SITE_VERDICTS = {
  go: { label: "可進下一階段", badge: "teal" },
  conditional: { label: "待補資料／條件推進", badge: "amber" },
  hold: { label: "暫緩／需重大補強", badge: "coral" },
};

export const SITE_COLUMNS = [
  { key: "grid", label: "① 併網（權重 6）", weight: 6, hint: "台電同意核供函／69kV+ 變電所距離／北部 2km" },
  { key: "land", label: "② 土地（權重 2）", weight: 2, hint: "工業或科學園區／分區／環評細目／鄰避" },
  { key: "pue", label: "③ 能效（PUE 閘門）", weight: 2, hint: "能源使用說明書 PUE ≤1.3(雲) / ≤1.4(代管)＋10% 綠電" },
  { key: "fiber", label: "④ 光纖（權重 2）", weight: 2, hint: "多電信物理雙路由／近 TWIX・TPIX・海纜" },
  { key: "water", label: "⑤ 水資源（權重 1）", weight: 1, hint: "工業用水／再生水備援／枯水期與閉迴路液冷" },
];

export function calcSiteReadiness(site) {
  let verifiedWeight = 0;
  let earnedWeight = 0;
  let redCount = 0;
  let tbdCount = 0;
  for (const col of SITE_COLUMNS) {
    const st = site[`${col.key}_status`];
    if (st === "red") redCount += 1;
    if (st === "tbd") {
      tbdCount += 1;
      continue;
    }
    const info = SITE_STATUSES[st];
    if (info && info.score !== null) {
      verifiedWeight += col.weight;
      earnedWeight += col.weight * info.score;
    }
  }
  const totalWeight = SITE_COLUMNS.reduce((s, c) => s + c.weight, 0);
  const pct = verifiedWeight ? Math.round((earnedWeight / verifiedWeight) * 100) : null;
  const coveragePct = Math.round((verifiedWeight / totalWeight) * 100);
  return { pct, coveragePct, redCount, tbdCount };
}

function extractSnippet(text, terms) {
  if (!text) return "";
  const lower = text.normalize("NFKC").toLowerCase();
  let hit = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (hit === -1 || idx < hit)) hit = idx;
  }
  if (hit === -1) return text.slice(0, 90);
  const start = Math.max(0, hit - 28);
  const end = Math.min(text.length, hit + 78);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

export function findDecks(decks, { query = "", pillar = "", audience = "" } = {}) {
  const terms = query
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const phrase = normalize(query);

  return decks
    .filter((deck) => (!pillar || deck.pillar === pillar) && (!audience || (deck.audience ?? []).includes(audience)))
    .flatMap((deck) => {
      const meta = normalize([
        deck.pillar,
        deck.pillar_name,
        deck.title,
        deck.subtitle,
        deck.summary,
        deck.topic,
        ...(deck.tags ?? []),
      ].join(" "));
      const full = meta + " " + (deck.slides ?? []).map((s) => normalize(s.text)).join(" ");
      if (!terms.every((t) => full.includes(normalize(t)))) return [];

      let matchPage = -1;
      let bestScore = 0;
      let snippet = "";

      if (phrase) {
        for (const [index, slide] of (deck.slides ?? []).entries()) {
          const textNorm = normalize(slide.text);
          const titleNorm = normalize(slide.title);
          const matches = terms.filter((t) => textNorm.includes(normalize(t))).length;
          const score =
            matches +
            (textNorm.includes(phrase) ? terms.length * 2 : 0) +
            (titleNorm.includes(phrase) ? terms.length * 3 : 0);
          if (score > bestScore) {
            bestScore = score;
            matchPage = index;
            snippet = extractSnippet(slide.text, terms);
          }
        }
      }
      return [{ deck, matchPage, snippet, score: bestScore }];
    })
    .sort((a, b) => b.score - a.score || b.deck.date.localeCompare(a.deck.date));
}

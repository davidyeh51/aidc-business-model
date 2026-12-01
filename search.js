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
    desc: "場址併網初評、六項選址矩陣、同案址模型 A/B 與 IRR 敏感度評估。",
    planned: true,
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
  "四種",
  "250 元",
  "4,560",
  "18 個月",
  "變壓器",
  "用電大戶",
  "模型 A",
  "客戶提案",
];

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

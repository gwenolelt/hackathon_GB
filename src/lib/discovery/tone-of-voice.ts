/**
 * Cercle 5.4 — Empreinte éditoriale (Tone of Voice), déterministe.
 * Analyse un échantillon de textes (site, réseaux, description utilisateur).
 */
import type { ToneOfVoice } from "@/schemas/evidence";

const STOP = new Set(
  "les des une un le la de du et en à au aux pour par sur dans avec plus nous vous notre nos votre vos est sont ce cette ces qui que quoi dont ou où son sa ses leur leurs tout tous toute toutes mais donc car ainsi aussi très bien être avoir fait faire site page accueil contact mentions légales cookies politique confidentialité menu plan voir lire suite découvrir cliquez ici the and for with you your our are this that from".split(" "),
);

export function analyzeTone(sample: string, defaults: Partial<ToneOfVoice> = {}): ToneOfVoice {
  const text = sample.slice(0, 12_000);
  const lower = ` ${text.toLowerCase()} `;
  const count = (re: RegExp) => (lower.match(re) ?? []).length;
  const vous = count(/\b(vous|votre|vos)\b/g);
  const tu = count(/\b(tu|ton|ta|tes|toi|t'|rejoins|découvre|viens)\b/g);
  const emojis = (text.match(/\p{Extended_Pictographic}/gu) ?? []).length;
  const exclamations = (text.match(/!/g) ?? []).length;
  const words = Math.max(1, text.split(/\s+/).length);

  const addressForm: ToneOfVoice["addressForm"] = vous + tu < 3 ? (defaults.addressForm ?? "vous") : tu > vous * 0.8 ? "tu" : "vous";
  const emojiRate = emojis / words;
  const emojiUsage: ToneOfVoice["emojiUsage"] = emojiRate > 0.006 ? "expressive" : emojis > 1 ? "subtle" : "none";
  const excl = exclamations / words;
  let formality: ToneOfVoice["formality"] = defaults.formality ?? "warm_professional";
  if (addressForm === "tu" && excl > 0.004) formality = "enthusiastic";
  else if (addressForm === "tu") formality = "casual";
  else if (/\b(conformément|arrêté|délibération|administré|usagers|prestations sociales)\b/.test(lower)) formality = "formal";
  else if (excl > 0.006 || emojiUsage === "expressive") formality = "enthusiastic";

  const en = count(/\b(the|and|with|our|your|welcome|discover)\b/g);
  const it = count(/\b(della|degli|benvenuti|nostro)\b/g);
  const co = count(/\b(di u|a nostra|benvenuti in|bonghjornu|e nostre)\b/g);
  const languages = ["fr"];
  if (en > 8) languages.push("en");
  if (it > 4) languages.push("it");
  if (co > 2) languages.push("co");

  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().normalize("NFC").split(/[^\p{L}'-]+/u)) {
    if (w.length < 5 || STOP.has(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const signatureKeywords = [...freq.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);

  return { addressForm, formality, emojiUsage, languages, signatureKeywords };
}

export function describeTone(t: ToneOfVoice): string {
  const formality = { formal: "Institutionnel", warm_professional: "Chaleureux & professionnel", casual: "Décontracté", enthusiastic: "Enthousiaste" }[t.formality];
  const address = { vous: "Vouvoiement", tu: "Tutoiement", neutral: "Neutre" }[t.addressForm];
  const langs = t.languages.map((l) => ({ fr: "Français", en: "Anglais", it: "Italien", co: "Corse" })[l] ?? l).join(" / ");
  return `${formality} • ${address} • ${langs}`;
}

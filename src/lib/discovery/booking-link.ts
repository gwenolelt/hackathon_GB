/**
 * Lien d'action principal du site (réserver, prendre rendez-vous, commander) : la page vers laquelle un visiteur
 * mobile doit pouvoir aller en un geste. On note les liens de la page d'accueil et on garde le meilleur,
 * sans jamais inventer d'URL (le lien est lu tel quel dans le HTML, avec sa source).
 */
export interface AnchorInfo {
  href: string;
  text: string;
}
export interface BookingLink {
  url: string;
  /** Libellé court pour un bouton mobile. */
  label: string;
  /** Texte du lien tel qu'affiché sur le site (preuve de provenance). */
  siteText: string;
}

const ACTION = /r[ée]serv|book(?:ing)?\b|prendre\s+(?:un\s+)?(?:rdv|rendez)|\brdv\b|commander|acheter|billetterie/i;
const NOT_PRIMARY = /mes\s|mon\s+compte|g[ée]rer|modifier|annul|conditions|mentions|fret|ouverture|r[ée]sident|tarif|promo|offre|newsletter|connexion|se\s+connecter|cgv|faq|aide/i;
const BOOKING_PATH = /r[ée]serv|booking|\/resa|\/search|billet|ticket|rdv|rendez|commande|order/i;

export function pickBookingLink(anchors: AnchorInfo[], baseUrl: string): BookingLink | undefined {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return undefined;
  }
  let best: { score: number; link: BookingLink } | undefined;
  for (const a of anchors) {
    const text = a.text.replace(/\s+/g, " ").trim();
    if (!text || text.length > 40 || !a.href || a.href.startsWith("#") || /^(javascript|mailto|tel):/i.test(a.href)) continue;
    let u: URL;
    try {
      u = new URL(a.href, base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol)) continue;
    // Le même site, ou une plateforme de réservation externe : jamais un réseau social
    if (/facebook|instagram|twitter|linkedin|youtube|tiktok/i.test(u.hostname)) continue;
    const isHome = u.pathname.replace(/\/+$/, "") === "" && u.hostname === base.hostname;
    let score = 0;
    if (ACTION.test(text)) score += 5;
    if (BOOKING_PATH.test(u.pathname)) score += 4;
    if (!ACTION.test(text) && !BOOKING_PATH.test(u.pathname)) continue;
    if (NOT_PRIMARY.test(text)) score -= 5;
    if (/immédiat|immediat|maintenant|en ligne|online/i.test(text)) score += 1.5;
    if (isHome) score -= 6; // « Réserver » qui renvoie à l'accueil n'est pas une page de réservation
    if (/pdf$/i.test(u.pathname)) score -= 6;
    if (!best || score > best.score) best = { score, link: { url: u.toString(), label: /r[ée]serv/i.test(text) ? "Réserver" : /rdv|rendez/i.test(text) ? "Prendre RDV" : /command/i.test(text) ? "Commander" : text.slice(0, 22), siteText: text } };
  }
  return best && best.score >= 5 ? best.link : undefined;
}

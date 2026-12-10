import { describe, expect, it } from "vitest";
import { extractMainContent, sectionsByHeading, renderMarkdown } from "@/lib/discovery/content-extractor";

const LONG = "La commune propose de nombreux services de proximité à ses habitants tout au long de l'année, avec un accueil du public assuré en mairie. ";

describe("extractMainContent", () => {
  it("garde le contenu du <main> et écarte menu, bandeau cookies, pied de page", () => {
    const html = `<body>
      <header><nav><ul><li><a href="/">Accueil</a></li><li><a href="/a">À propos</a></li><li><a href="/c">Contact</a></li></ul></nav></header>
      <div class="cookie-banner"><p>Nous utilisons des cookies pour améliorer votre expérience sur le site.</p></div>
      <main><h1>Démarches</h1><p>${LONG}</p><h2>État civil</h2><p>${LONG}</p><ul><li>Acte de naissance</li><li>Acte de mariage</li></ul></main>
      <footer><p>Mentions légales — Plan du site — © 2026 Tous droits réservés à la commune</p></footer></body>`;
    const r = extractMainContent(html);
    expect(r.container).toBe("semantic");
    expect(r.text).toContain("Démarches");
    expect(r.text).toContain("- Acte de naissance");
    expect(r.text).not.toMatch(/cookies|Mentions légales|À propos/);
  });

  it("choisit le bloc de contenu par densité de liens quand il n'y a pas de <main>", () => {
    const links = Array.from({ length: 12 }, (_, i) => `<li><a href="/p${i}">Rubrique ${i}</a></li>`).join("");
    const html = `<body><div id="wrapper">
      <div class="col-left"><ul>${links}</ul></div>
      <div class="col-right"><h1>Notre histoire</h1><p>${LONG}</p><p>${LONG}</p><p>${LONG}</p></div></div></body>`;
    const r = extractMainContent(html);
    expect(r.container).toBe("scored");
    expect(r.text).toContain("Notre histoire");
    expect(r.text).not.toContain("Rubrique 3");
  });

  it("conserve la hiérarchie, les tableaux et les accordéons", () => {
    const html = `<main><h1>Tarifs</h1><p>${LONG}</p>
      <table><tr><th>Prestation</th><th>Prix</th></tr><tr><td>Coupe</td><td>25 €</td></tr></table>
      <details><summary>Faut-il réserver ?</summary><p>Oui, la réservation est conseillée pour toutes les prestations proposées.</p></details></main>`;
    const r = extractMainContent(html);
    expect(r.blocks.find((b) => b.type === "table")).toBeTruthy();
    expect(r.markdown).toContain("| Prestation | Prix |");
    expect(r.markdown).toContain("#### Faut-il réserver ?");
    const md = renderMarkdown(r.blocks);
    expect(md.startsWith("# Tarifs")).toBe(true);
  });

  it("découpe en rubriques par titre", () => {
    const html = `<main><h1>Vie pratique</h1><p>${LONG}</p><h2>Horaires</h2><p>Du lundi au vendredi de 9h à 12h et de 14h à 17h, accueil du public en mairie.</p><h2>Contact</h2><p>${LONG}</p></main>`;
    const secs = sectionsByHeading(extractMainContent(html).blocks);
    expect(secs.map((s) => s.heading)).toEqual(["Vie pratique", "Horaires", "Contact"]);
    expect(secs[1].text).toContain("lundi au vendredi");
  });

  it("écarte les liens isolés et les boutons d'action", () => {
    const html = `<main><h1>Actualités</h1><p>${LONG}</p><p><a href="/x">En savoir plus</a></p><p>Lire la suite</p></main>`;
    const r = extractMainContent(html);
    expect(r.text).not.toMatch(/En savoir plus|Lire la suite/);
  });
});

describe("sites à l'ancienne (tableaux de mise en page, méga-menus)", () => {
  it("ne confond ni le menu déroulant ni le tableau de mise en page avec le contenu", () => {
    const sub = (n: number) => `<td class="niv2"><a href="/s${n}">Sous-rubrique ${n}</a></td>`;
    const html = `<body><table><tr><td>
      <div id="menutop"><ul class="menutop">
        ${[1, 2, 3, 4].map((n) => `<li><a href="/r${n}">Rubrique ${n}</a><div class="menupop"><table><tr>${sub(n)}${sub(n + 10)}</tr></table></div></li>`).join("")}
      </ul></div>
      </td></tr><tr><td><h1>Bienvenue à Corte</h1><p>${LONG}</p><p>${LONG}</p></td></tr></table></body>`;
    const r = extractMainContent(html);
    expect(r.text).toContain("Bienvenue à Corte");
    expect(r.text).not.toMatch(/Sous-rubrique|Rubrique \d/);
  });

  it("garde une vraie liste de liens utile quand elle fait partie du contenu", () => {
    const html = `<main><h1>Téléchargements</h1><p>${LONG}</p><ul><li><a href="/a.pdf">Formulaire de demande de carte d'identité (PDF)</a></li><li><a href="/b.pdf">Formulaire de demande de passeport (PDF)</a></li><li><a href="/c.pdf">Formulaire de recensement citoyen (PDF)</a></li></ul></main>`;
    expect(extractMainContent(html).text).toContain("Formulaire de demande de passeport");
  });
});

describe("removeSharedBoilerplate", () => {
  it("retire les blocs communs à la plupart des pages et les titres orphelins", async () => {
    const { removeSharedBoilerplate } = await import("@/lib/discovery/content-extractor");
    type B = import("@/lib/discovery/content-extractor").ContentBlock;
    const widget: B[] = [{ type: "heading", level: 2, text: "Agenda" }, { type: "list", ordered: false, items: ["13 décembre — Concert"] }];
    const page = (n: number): B[] => [...widget, { type: "heading", level: 1, text: `Page ${n}` }, { type: "paragraph", text: `Contenu propre à la page ${n}` }];
    const out = removeSharedBoilerplate([page(1), page(2), page(3), page(4)]);
    expect(out[0].map((b) => (b.type === "heading" || b.type === "paragraph" ? b.text : b.type))).toEqual(["Page 1", "Contenu propre à la page 1"]);
    // sous 3 pages : aucune suppression
    expect(removeSharedBoilerplate([page(1), page(2)])[0]).toHaveLength(4);
  });
});

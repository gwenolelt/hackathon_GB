import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hasWebSearchProvider,
  guessDomains,
  parseDuckDuckGoResults,
  relevanceOfPage,
  relevanceOfSearchHit,
  webSearch,
  webSearchQueries,
} from "@/lib/discovery/web-search";
import type { EntityCandidate } from "@/schemas/entity";

const entity: EntityCandidate = {
  id: "siret:12345678901234",
  kind: "enterprise",
  displayName: "Atelier Lune",
  city: "Ajaccio",
  postalCode: "20000",
  siren: "123456789",
  siret: "12345678901234",
  activeStatus: "active",
  openEstablishmentsCount: 1,
  officialLabels: [],
  rawSource: "sirene",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("recherche DuckDuckGo", () => {
  it("parse les liens de résultats et décode les URLs de redirection", () => {
    const hits = parseDuckDuckGoResults(`
      <div class="result">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fatelier-lune.fr%2F">Atelier Lune</a>
        <a class="result__snippet">Artisan à Ajaccio</a>
      </div>
      <div class="result"><a class="result__a" href="//duckduckgo.com/about">Lien non résultat</a></div>
    `);

    expect(hits).toEqual([
      {
        url: "https://atelier-lune.fr/",
        title: "Atelier Lune",
        snippet: "Artisan à Ajaccio",
        provider: "duckduckgo-search",
      },
    ]);
  });

  it("interroge DuckDuckGo sans clé quand aucun fournisseur payant n'est configuré", async () => {
    vi.stubEnv("TAVILY_API_KEY", "");
    vi.stubEnv("SERPER_API_KEY", "");
    vi.stubEnv("BRAVE_SEARCH_API_KEY", "");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<div class="result"><a class="result__a" href="https://atelier-lune.fr/">Atelier Lune</a></div>', {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(hasWebSearchProvider()).toBe(true);
    await expect(webSearch("12345678901234 Atelier Lune")).resolves.toMatchObject([
      { url: "https://atelier-lune.fr/", provider: "duckduckgo-search" },
    ]);
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("q")).toBe("12345678901234 Atelier Lune");
  });

  it("construit des recherches de site et de réseaux avec le SIRET", () => {
    const queries = webSearchQueries(entity);

    expect(queries[0]).toBe('"Atelier Lune" site officiel');
    expect(queries.some((query) => query.includes(entity.siret!))).toBe(true);
    expect(queries[3]).toMatch(/instagram.*facebook.*linkedin.*youtube.*tiktok/);
  });

  it("ne contraint pas la recherche d'une marque connue à son SIRET ou à sa ville", () => {
    const orange = { ...entity, displayName: "Orange", legalName: undefined, city: undefined, siret: undefined, siren: undefined };

    expect(webSearchQueries(orange)[0]).toBe('"Orange" site officiel');
  });

  it("reconnaît une marque dans le titre et le domaine même si le nom légal est plus long", () => {
    const fnac = { ...entity, displayName: "Fnac Darty Participations et Services" };
    const hit = {
      url: "https://www.fnac.com/",
      title: "Fnac : livres, high-tech et électroménager",
      snippet: "Achats en ligne",
      provider: "duckduckgo-search",
    };

    expect(relevanceOfSearchHit(hit, fnac)).toBeGreaterThanOrEqual(3);
  });

  it("essaie les domaines de marque quand le SIRET ne fournit qu'un nom légal long", async () => {
    const fnac = { ...entity, displayName: "Fnac Darty Participations et Services" };
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "https://www.fnac.com/") {
          return Promise.resolve(
            new Response("<html><title>Fnac</title><body>Bienvenue chez Fnac</body></html>", {
              status: 200,
              headers: { "content-type": "text/html; charset=utf-8" },
            }),
          );
        }
        return Promise.resolve(new Response("", { status: 404 }));
      }),
    );

    await expect(guessDomains(fnac)).resolves.toMatchObject({ url: "https://www.fnac.com/" });
  });

  it("donne priorité à la correspondance exacte du SIRET dans le score anti-homonymes", () => {
    expect(relevanceOfPage("SIRET 12345678901234", entity)).toBe(5);
  });
});

import { describe, expect, it } from "vitest";
import { pickBookingLink } from "@/lib/discovery/booking-link";

describe("lien de réservation", () => {
  it("choisit « Réservation immédiate » plutôt que « Mes billets », les tarifs ou le lien vers l'accueil (Corsica Ferries)", () => {
    const l = pickBookingLink(
      [
        { href: "/corsica-club/", text: "Mes billets et points" },
        { href: "https://www.corsica-ferries.fr/", text: "Réserver mon ferry" },
        { href: "/resa/ticket/", text: "Gérer / modifier mes billets" },
        { href: "/promo/tarifs.html", text: "Tarifs standard / flex" },
        { href: "/voyage/reservation-ferry.html", text: "Réservation immédiate" },
      ],
      "https://www.corsica-ferries.fr/",
    );
    expect(l?.url).toBe("https://www.corsica-ferries.fr/voyage/reservation-ferry.html");
    expect(l?.label).toBe("Réserver");
  });
  it("résout un lien relatif et ignore les ancres vides", () => {
    expect(pickBookingLink([{ href: "#", text: "Réservations" }, { href: "/tsw/search/", text: "Réserver" }], "https://www.corsicalinea.com/")?.url).toBe("https://www.corsicalinea.com/tsw/search/");
  });
  it("ne renvoie rien sans lien d'action (jamais d'URL inventée)", () => {
    expect(pickBookingLink([{ href: "/contact", text: "Contact" }, { href: "/a-propos", text: "À propos" }], "https://exemple.fr/")).toBeUndefined();
  });
});

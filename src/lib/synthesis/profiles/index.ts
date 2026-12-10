/**
 * Profils métier déclaratifs (réutilisables) : à partir du code NAF, de la nature juridique
 * et du profil choisi, on déduit le starter GoodBarber, le registre de style, les rubriques
 * mobiles typées (mutation Web-to-Mobile), les personas d'audit et le pack de rétention.
 *
 * Ajouter un métier = ajouter une entrée ici, sans toucher au pipeline.
 */
import type { EntityCandidate } from "@/schemas/entity";
import type { GbRegister, GbStarter, SectionType } from "@/schemas/blueprint";

export type BusinessCategory =
  | "restaurant" | "bakery" | "food_shop" | "retail_shop" | "ecommerce" | "hotel_tourism" | "service_artisan"
  | "beauty_wellness" | "health" | "tech_digital" | "professional_services" | "municipality" | "public_institution"
  | "association_club" | "association_culture" | "association_social" | "education" | "media_creator" | "event" | "default";

/** Texte qui s'adapte au tutoiement / vouvoiement. */
export type Copy = string | { vous: string; tu: string };

export interface SectionTemplate {
  key: string;
  title: Copy;
  type: SectionType;
  icon: string;
  rationale: string;
  inMainMenu: boolean;
  /** Ne garder la rubrique que si la donnée existe (ex: flux, PDF, événements). */
  requires?: "events" | "establishments_multi" | "pdf_or_products" | "gallery" | "faq" | "feed_articles" | "officials" | "pois" | "video";
}

export interface PersonaTemplate {
  name: string;
  avatar: string;
  goal: string;
  targetSectionKey: string;
}

export interface BusinessProfile {
  id: BusinessCategory;
  label: string;
  starter: GbStarter;
  register: GbRegister;
  appType: "content" | "ecommerce";
  sectorSeed: string;
  menuType: "tab_bar" | "floating_tab_bar" | "clean_tab_bar" | "minimal_tab_bar" | "bold_tab_bar" | "side_menu";
  defaultFontHeading: string;
  defaultFontBody: string;
  sections: SectionTemplate[];
  personas: PersonaTemplate[];
  pushes: Array<{ title: Copy; message: Copy; timingHint: string }>;
  formFields: Array<{ label: string; type: string; required: boolean }>;
  formTitle: Copy;
  customCode: { title: string; purpose: string };
  heroPromise: Copy;
}

const common = {
  about: { key: "about", title: "À propos", type: "about" as const, icon: "info", rationale: "Rassure et raconte l'histoire : contenu sourcé des registres officiels et du site.", inMainMenu: false },
  map: { key: "map", title: { vous: "Nous trouver", tu: "Nous trouver" }, type: "map" as const, icon: "map-pin", rationale: "Itinéraire en 1 tap depuis le GPS du téléphone : réflexe mobile n°1.", inMainMenu: true },
  faq: { key: "faq", title: "Questions fréquentes", type: "article" as const, icon: "help-circle", rationale: "Répond aux vraies questions du public (Voice of Customer) avant même l'appel.", inMainMenu: false, requires: "faq" as const },
  news: { key: "news", title: "Actualités", type: "article" as const, icon: "newspaper", rationale: "Flux vivant détecté : les nouveautés remontent automatiquement.", inMainMenu: true, requires: "feed_articles" as const },
  gallery: { key: "gallery", title: "Galerie", type: "photo" as const, icon: "image", rationale: "Le visuel vend sur mobile : photos réelles curées (pas de logos partenaires ni d'icônes).", inMainMenu: false, requires: "gallery" as const },
  events: { key: "agenda", title: "Agenda", type: "event" as const, icon: "calendar", rationale: "Vrais événements à venir (site, ICS ou OpenAgenda) avec ajout au calendrier natif.", inMainMenu: true, requires: "events" as const },
};

const PROFILES: BusinessProfile[] = [
  {
    id: "restaurant", label: "Restaurant / Café", starter: "restaurant", register: "warm", appType: "content", sectorSeed: "#B5452B", menuType: "floating_tab_bar",
    defaultFontHeading: "Playfair Display", defaultFontBody: "Lato",
    heroPromise: { vous: "Réservez votre table en 2 taps", tu: "Réserve ta table en 2 taps" },
    sections: [
      { key: "menu", title: "La Carte", type: "article", icon: "utensils", rationale: "Le menu est la 1re raison d'ouvrir l'app d'un restaurant : plats et prix extraits (PDF/site).", inMainMenu: true },
      { key: "booking", title: "Réserver", type: "form", icon: "calendar-check", rationale: "Formulaire métier (couverts, date, allergies) au lieu d'un simple « Contact ».", inMainMenu: true },
      common.map, common.gallery, common.faq, common.events, common.about,
    ],
    formTitle: "Réserver une table",
    formFields: [
      { label: "Nom", type: "text", required: true }, { label: "Téléphone", type: "phone", required: true },
      { label: "Date et heure", type: "datetime", required: true }, { label: "Nombre de couverts", type: "number", required: true },
      { label: "Allergies / régimes", type: "textarea", required: false },
    ],
    personas: [
      { name: "Léa, touriste affamée", avatar: "🧳", goal: "Voir la carte et les prix", targetSectionKey: "menu" },
      { name: "Marc, habitué", avatar: "🍷", goal: "Réserver pour ce soir", targetSectionKey: "booking" },
      { name: "Nadia, allergique", avatar: "🥜", goal: "Trouver l'adresse et l'accès", targetSectionKey: "map" },
    ],
    pushes: [
      { title: "Menu du jour", message: { vous: "Le plat du jour vous attend, réservez avant midi !", tu: "Le plat du jour t'attend, réserve avant midi !" }, timingHint: "Tous les jours à 10h30" },
      { title: "Soirée spéciale", message: { vous: "Ce week-end, une soirée à ne pas manquer.", tu: "Ce week-end, une soirée à ne pas manquer." }, timingHint: "Jeudi 17h" },
    ],
    customCode: { title: "Calculateur de portions", purpose: "Estimer les quantités et le budget d'un repas de groupe ou d'un plateau traiteur." },
  },
  {
    id: "bakery", label: "Boulangerie / Pâtisserie", starter: "restaurant", register: "handcrafted", appType: "content", sectorSeed: "#A8652A", menuType: "tab_bar",
    defaultFontHeading: "Lora", defaultFontBody: "Nunito",
    heroPromise: { vous: "Commandez vos viennoiseries pour demain", tu: "Commande tes viennoiseries pour demain" },
    sections: [
      { key: "products", title: "Nos créations", type: "article", icon: "croissant", rationale: "Pains, gâteaux et spécialités avec prix : ce que le client cherche en premier.", inMainMenu: true },
      { key: "order", title: "Commander", type: "form", icon: "shopping-bag", rationale: "Pré-commande (gâteau d'anniversaire, plateaux) : formulaire métier dédié.", inMainMenu: true },
      common.map, common.gallery, common.faq, common.about,
    ],
    formTitle: "Pré-commander",
    formFields: [
      { label: "Nom", type: "text", required: true }, { label: "Téléphone", type: "phone", required: true },
      { label: "Produit souhaité", type: "textarea", required: true }, { label: "Date de retrait", type: "date", required: true },
    ],
    personas: [
      { name: "Paul, pressé le matin", avatar: "🥐", goal: "Vérifier les horaires d'ouverture", targetSectionKey: "map" },
      { name: "Inès, anniversaire samedi", avatar: "🎂", goal: "Commander un gâteau", targetSectionKey: "order" },
      { name: "Hugo, gourmand", avatar: "🍞", goal: "Voir les spécialités", targetSectionKey: "products" },
    ],
    pushes: [{ title: "Sortie du four", message: "Les fournées de 16h sont prêtes !", timingHint: "16h en semaine" }],
    customCode: { title: "Simulateur de commande traiteur", purpose: "Calculer les quantités de pièces pour une réception selon le nombre d'invités." },
  },
  {
    id: "food_shop", label: "Commerce alimentaire", starter: "grocery", register: "natural", appType: "content", sectorSeed: "#3D7A3C", menuType: "tab_bar",
    defaultFontHeading: "Poppins", defaultFontBody: "Lato",
    heroPromise: { vous: "Les produits frais du moment", tu: "Les produits frais du moment" },
    sections: [
      { key: "products", title: "Nos produits", type: "article", icon: "basket", rationale: "Arrivages et produits phares, avec origine et prix.", inMainMenu: true },
      { key: "order", title: "Commander", type: "form", icon: "shopping-bag", rationale: "Commande à retirer en boutique.", inMainMenu: true },
      common.map, common.gallery, common.faq, common.about,
    ],
    formTitle: "Commander à retirer",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Téléphone", type: "phone", required: true }, { label: "Ma liste", type: "textarea", required: true }],
    personas: [
      { name: "Claire, locavore", avatar: "🥕", goal: "Voir les arrivages", targetSectionKey: "products" },
      { name: "Yanis, pressé", avatar: "⏱️", goal: "Commander à l'avance", targetSectionKey: "order" },
      { name: "Odile, retraitée", avatar: "👵", goal: "Trouver horaires et adresse", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Arrivage", message: "Nouvel arrivage de produits frais aujourd'hui.", timingHint: "Matin des jours d'arrivage" }],
    customCode: { title: "Calendrier des saisons", purpose: "Afficher les fruits et légumes de saison du mois en cours." },
  },
  {
    id: "retail_shop", label: "Boutique / Commerce", starter: "other_shop", register: "elegant", appType: "ecommerce", sectorSeed: "#2F5D8A", menuType: "floating_tab_bar",
    defaultFontHeading: "DM Serif Display", defaultFontBody: "Inter",
    heroPromise: { vous: "La nouvelle collection est arrivée", tu: "La nouvelle collection est arrivée" },
    sections: [
      { key: "shop", title: "Boutique", type: "shop", icon: "shopping-bag", rationale: "Catalogue avec variantes et prix : achat natif dans l'app.", inMainMenu: true, requires: "pdf_or_products" },
      { key: "lookbook", title: "Nouveautés", type: "article", icon: "sparkles", rationale: "Mises en avant éditoriales des arrivages.", inMainMenu: true },
      common.map, common.gallery, common.faq, common.about,
    ],
    formTitle: "Demander un produit",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Produit recherché", type: "textarea", required: true }],
    personas: [
      { name: "Sarah, fidèle", avatar: "🛍️", goal: "Voir les nouveautés", targetSectionKey: "lookbook" },
      { name: "Tom, cadeau de dernière minute", avatar: "🎁", goal: "Acheter un produit", targetSectionKey: "shop" },
      { name: "Mme Rossi", avatar: "📍", goal: "Trouver la boutique", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Nouvelle collection", message: { vous: "Découvrez les nouveautés en avant-première.", tu: "Découvre les nouveautés en avant-première." }, timingHint: "À chaque arrivage" }],
    customCode: { title: "Guide des tailles", purpose: "Aider à choisir la bonne taille ou le bon produit en 3 questions." },
  },
  {
    id: "ecommerce", label: "E-commerce", starter: "ecommerce", register: "neutral", appType: "ecommerce", sectorSeed: "#2F3E9E", menuType: "floating_tab_bar",
    defaultFontHeading: "Poppins", defaultFontBody: "Inter",
    heroPromise: { vous: "Livraison rapide, retours faciles", tu: "Livraison rapide, retours faciles" },
    sections: [
      { key: "shop", title: "Boutique", type: "shop", icon: "shopping-bag", rationale: "Catalogue natif (produits + variantes) synchronisé depuis la boutique détectée.", inMainMenu: true },
      { key: "blog", title: "Le Mag", type: "article", icon: "newspaper", rationale: "Contenu éditorial pour la rétention.", inMainMenu: true, requires: "feed_articles" },
      common.faq, common.about,
    ],
    formTitle: "Contacter le service client",
    formFields: [{ label: "Email", type: "email", required: true }, { label: "N° de commande", type: "text", required: false }, { label: "Message", type: "textarea", required: true }],
    personas: [
      { name: "Julie, acheteuse mobile", avatar: "📱", goal: "Acheter un produit", targetSectionKey: "shop" },
      { name: "Karim, hésitant", avatar: "🤔", goal: "Lire les réponses aux questions", targetSectionKey: "faq" },
      { name: "Anne, curieuse", avatar: "📰", goal: "Découvrir la marque", targetSectionKey: "about" },
    ],
    pushes: [{ title: "Vente flash", message: "-20 % pendant 24 h seulement.", timingHint: "Ponctuel" }],
    customCode: { title: "Quiz produit", purpose: "Recommander le produit idéal en 3 questions." },
  },
  {
    id: "hotel_tourism", label: "Hôtel / Tourisme", starter: "tourism", register: "elegant", appType: "content", sectorSeed: "#1E7A8C", menuType: "floating_tab_bar",
    defaultFontHeading: "Cormorant Garamond", defaultFontBody: "Montserrat",
    heroPromise: { vous: "Votre séjour, dans votre poche", tu: "Ton séjour, dans ta poche" },
    sections: [
      { key: "rooms", title: "Séjourner", type: "article", icon: "bed", rationale: "Chambres, services et tarifs : l'essentiel avant réservation.", inMainMenu: true },
      { key: "booking", title: "Réserver", type: "form", icon: "calendar-check", rationale: "Demande de réservation (dates, voyageurs) en 1 écran.", inMainMenu: true },
      { key: "around", title: "Autour de nous", type: "map", icon: "compass", rationale: "POI OpenStreetMap à proximité (plages, parkings, monuments) : la conciergerie dans la poche.", inMainMenu: true, requires: "pois" },
      common.gallery, common.events, common.faq, common.about,
    ],
    formTitle: "Demande de réservation",
    formFields: [
      { label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true },
      { label: "Arrivée", type: "date", required: true }, { label: "Départ", type: "date", required: true }, { label: "Voyageurs", type: "number", required: true },
    ],
    personas: [
      { name: "Emma, en voyage de noces", avatar: "💍", goal: "Réserver un séjour", targetSectionKey: "booking" },
      { name: "Lukas, touriste allemand", avatar: "🗺️", goal: "Explorer les alentours", targetSectionKey: "around" },
      { name: "Famille Martin", avatar: "👨‍👩‍👧", goal: "Voir les chambres", targetSectionKey: "rooms" },
    ],
    pushes: [{ title: "Bienvenue !", message: { vous: "Bienvenue ! Le wifi et le petit-déjeuner sont dans l'app.", tu: "Bienvenue ! Le wifi et le petit-déj sont dans l'app." }, timingHint: "À l'entrée dans la zone (geofencing)" }],
    customCode: { title: "Guide du séjour", purpose: "Check-list d'arrivée, codes utiles et activités selon la météo." },
  },
  {
    id: "service_artisan", label: "Artisan / Prestataire", starter: "services", register: "natural", appType: "content", sectorSeed: "#3D5A3C", menuType: "tab_bar",
    defaultFontHeading: "Montserrat", defaultFontBody: "Open Sans",
    heroPromise: { vous: "Votre devis gratuit en 2 minutes", tu: "Ton devis gratuit en 2 minutes" },
    sections: [
      { key: "services", title: "Prestations", type: "article", icon: "wrench", rationale: "Prestations et tarifs indicatifs, labels officiels (RGE, Qualibat…) mis en avant.", inMainMenu: true },
      { key: "quote", title: "Demander un devis", type: "form", icon: "file-text", rationale: "Formulaire métier (type de travaux, surface, photos) : génère des leads qualifiés.", inMainMenu: true },
      { key: "realisations", title: "Réalisations", type: "photo", icon: "image", rationale: "Avant/après : la preuve visuelle du savoir-faire.", inMainMenu: false, requires: "gallery" },
      common.map, common.faq, common.about,
    ],
    formTitle: "Demande de devis",
    formFields: [
      { label: "Nom", type: "text", required: true }, { label: "Téléphone", type: "phone", required: true },
      { label: "Type de travaux", type: "select", required: true }, { label: "Adresse du chantier", type: "text", required: false }, { label: "Description", type: "textarea", required: true },
    ],
    personas: [
      { name: "Marc, propriétaire", avatar: "🏠", goal: "Obtenir un devis", targetSectionKey: "quote" },
      { name: "Sophie, comparatrice", avatar: "🔍", goal: "Voir les prestations et labels", targetSectionKey: "services" },
      { name: "Gérard, urgence fuite", avatar: "🚨", goal: "Appeler / trouver l'adresse", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Entretien annuel", message: { vous: "Pensez à l'entretien annuel de votre installation.", tu: "Pense à l'entretien annuel de ton installation." }, timingHint: "Automne" }],
    customCode: { title: "Estimateur de devis", purpose: "Estimer une fourchette de prix selon le type de travaux et la surface." },
  },
  {
    id: "beauty_wellness", label: "Beauté / Bien-être", starter: "bookings", register: "warm", appType: "content", sectorSeed: "#A0516E", menuType: "floating_tab_bar",
    defaultFontHeading: "Playfair Display", defaultFontBody: "Raleway",
    heroPromise: { vous: "Prenez soin de vous, réservez en 1 minute", tu: "Prends soin de toi, réserve en 1 minute" },
    sections: [
      { key: "services", title: "Soins & tarifs", type: "article", icon: "sparkles", rationale: "Carte des prestations avec durée et prix.", inMainMenu: true },
      { key: "booking", title: "Prendre RDV", type: "form", icon: "calendar-check", rationale: "Demande de rendez-vous (prestation, créneau).", inMainMenu: true },
      common.gallery, common.map, common.faq, common.about,
    ],
    formTitle: "Prendre rendez-vous",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Téléphone", type: "phone", required: true }, { label: "Prestation", type: "select", required: true }, { label: "Créneau souhaité", type: "datetime", required: true }],
    personas: [
      { name: "Chloé, mariage samedi", avatar: "💄", goal: "Prendre rendez-vous", targetSectionKey: "booking" },
      { name: "Ana, curieuse", avatar: "💆", goal: "Voir les tarifs", targetSectionKey: "services" },
      { name: "Sam, nouveau client", avatar: "📍", goal: "Trouver le salon", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Créneau libéré", message: "Un créneau vient de se libérer cet après-midi.", timingHint: "Temps réel" }],
    customCode: { title: "Diagnostic beauté", purpose: "Recommander un soin en 3 questions." },
  },
  {
    id: "health", label: "Santé", starter: "services", register: "institutional", appType: "content", sectorSeed: "#2B7A78", menuType: "tab_bar",
    defaultFontHeading: "Source Sans 3", defaultFontBody: "Source Sans 3",
    heroPromise: { vous: "Informations pratiques et rendez-vous", tu: "Infos pratiques et rendez-vous" },
    sections: [
      { key: "services", title: "Consultations", type: "article", icon: "stethoscope", rationale: "Actes, tarifs conventionnés et informations pratiques.", inMainMenu: true },
      { key: "booking", title: "Demande de RDV", type: "form", icon: "calendar-check", rationale: "Demande de rendez-vous non urgente.", inMainMenu: true },
      common.map, common.faq, common.about,
    ],
    formTitle: "Demande de rendez-vous",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Téléphone", type: "phone", required: true }, { label: "Motif", type: "textarea", required: false }],
    personas: [
      { name: "Patient régulier", avatar: "🩺", goal: "Demander un RDV", targetSectionKey: "booking" },
      { name: "Nouveau patient", avatar: "🧭", goal: "Trouver le cabinet", targetSectionKey: "map" },
      { name: "Parent inquiet", avatar: "👪", goal: "Lire les infos pratiques", targetSectionKey: "faq" },
    ],
    pushes: [{ title: "Rappel", message: "Pensez à votre rappel de vaccination.", timingHint: "Saisonnier" }],
    customCode: { title: "Préparer sa consultation", purpose: "Check-list des documents à apporter." },
  },
  {
    id: "tech_digital", label: "Tech / Numérique", starter: "other_content", register: "tech", appType: "content", sectorSeed: "#3446C9", menuType: "floating_tab_bar",
    defaultFontHeading: "Plus Jakarta Sans", defaultFontBody: "Inter",
    heroPromise: { vous: "Toute l'actualité produit dans votre poche", tu: "Toute l'actu produit dans ta poche" },
    sections: [
      { key: "news", title: "Actualités", type: "article", icon: "newspaper", rationale: "Blog / changelog détecté en flux vivant.", inMainMenu: true },
      { key: "solutions", title: "Solutions", type: "article", icon: "layers", rationale: "Offre produit reformulée pour le mobile (pas la page « Solutions » du site recopiée).", inMainMenu: true },
      { key: "videos", title: "Vidéos", type: "video", icon: "play", rationale: "Chaîne YouTube détectée : tutoriels et démos.", inMainMenu: false, requires: "video" },
      { key: "contact", title: "Parler à un expert", type: "form", icon: "message-circle", rationale: "Prise de contact qualifiée (besoin, taille d'équipe).", inMainMenu: true },
      common.events, common.map, common.faq, common.about,
    ],
    formTitle: "Parler à un expert",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email professionnel", type: "email", required: true }, { label: "Société", type: "text", required: false }, { label: "Votre projet", type: "textarea", required: true }],
    personas: [
      { name: "Agence partenaire", avatar: "🧑‍💼", goal: "Découvrir les solutions", targetSectionKey: "solutions" },
      { name: "Client actif", avatar: "💻", goal: "Lire les nouveautés", targetSectionKey: "news" },
      { name: "Prospect", avatar: "📞", goal: "Contacter un expert", targetSectionKey: "contact" },
    ],
    pushes: [{ title: "Nouveauté", message: "Une nouvelle fonctionnalité vient de sortir.", timingHint: "À chaque release" }],
    customCode: { title: "Simulateur de ROI", purpose: "Estimer le gain de temps ou d'argent apporté par la solution." },
  },
  {
    id: "professional_services", label: "Services professionnels", starter: "services", register: "neutral", appType: "content", sectorSeed: "#2C3E66", menuType: "tab_bar",
    defaultFontHeading: "Libre Baskerville", defaultFontBody: "Source Sans 3",
    heroPromise: { vous: "Un expert à votre écoute", tu: "Un expert à ton écoute" },
    sections: [
      { key: "services", title: "Expertises", type: "article", icon: "briefcase", rationale: "Domaines d'intervention clairs et rassurants.", inMainMenu: true },
      { key: "contact", title: "Prendre RDV", type: "form", icon: "calendar-check", rationale: "Demande de rendez-vous qualifiée.", inMainMenu: true },
      common.news, common.map, common.faq, common.about,
    ],
    formTitle: "Prendre rendez-vous",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Objet", type: "textarea", required: true }],
    personas: [
      { name: "Dirigeant de TPE", avatar: "👔", goal: "Comprendre les expertises", targetSectionKey: "services" },
      { name: "Particulier", avatar: "📄", goal: "Prendre RDV", targetSectionKey: "contact" },
      { name: "Client existant", avatar: "📍", goal: "Trouver le cabinet", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Échéance", message: "Rappel : une échéance fiscale approche.", timingHint: "Calendrier fiscal" }],
    customCode: { title: "Simulateur", purpose: "Simulateur métier simple (ex. frais, charges)." },
  },
  {
    id: "municipality", label: "Commune / Mairie", starter: "other_content", register: "institutional", appType: "content", sectorSeed: "#1F4E8C", menuType: "tab_bar",
    defaultFontHeading: "Marianne, Source Sans 3", defaultFontBody: "Source Sans 3",
    heroPromise: { vous: "Votre ville dans votre poche", tu: "Ta ville dans ta poche" },
    sections: [
      { key: "services", title: "Démarches & services", type: "article", icon: "file-text", rationale: "Horaires officiels Service Public, démarches fréquentes : la raison n°1 d'ouvrir l'app de la mairie.", inMainMenu: true },
      { key: "news", title: "Actualités", type: "article", icon: "newspaper", rationale: "Alertes et actualités municipales (flux du site officiel si détecté).", inMainMenu: true },
      { key: "agenda", title: "Agenda", type: "event", icon: "calendar", rationale: "Événements locaux réels (OpenAgenda) avec ajout au calendrier.", inMainMenu: true, requires: "events" },
      { key: "around", title: "Carte de la ville", type: "map", icon: "map", rationale: "Mairie + équipements publics et POI OpenStreetMap (parkings, écoles, sport, culture).", inMainMenu: true },
      { key: "council", title: "Conseil municipal", type: "about", icon: "users", rationale: "Élus issus du registre officiel (Maire et adjoints).", inMainMenu: false, requires: "officials" },
      { key: "report", title: "Signaler un problème", type: "form", icon: "alert-triangle", rationale: "Signalement citoyen géolocalisé (voirie, éclairage, propreté).", inMainMenu: false },
      { key: "discover", title: "Patrimoine & visites", type: "photo", icon: "camera", rationale: "Photos libres des lieux remarquables de la commune (Wikidata / Wikimedia Commons).", inMainMenu: false, requires: "gallery" },
      common.faq, common.about,
    ],
    formTitle: "Signaler un problème",
    formFields: [
      { label: "Catégorie", type: "select", required: true }, { label: "Adresse / lieu", type: "text", required: true },
      { label: "Photo", type: "image", required: false }, { label: "Description", type: "textarea", required: true }, { label: "Email (pour le suivi)", type: "email", required: false },
    ],
    personas: [
      { name: "Fatima, nouvelle habitante", avatar: "🏡", goal: "Connaître les horaires de la mairie", targetSectionKey: "services" },
      { name: "Jean, retraité actif", avatar: "🎭", goal: "Voir les événements du week-end", targetSectionKey: "agenda" },
      { name: "Théo, parent", avatar: "🚸", goal: "Signaler un problème de voirie", targetSectionKey: "report" },
    ],
    pushes: [
      { title: "Alerte météo", message: "Vigilance orange : consultez les consignes dans l'app.", timingHint: "Événementiel" },
      { title: "Ce week-end", message: "Découvrez les événements de la commune ce week-end.", timingHint: "Vendredi 17h" },
    ],
    customCode: { title: "Guide du tri sélectif", purpose: "Trouver la bonne poubelle pour un déchet et les jours de collecte." },
  },
  {
    id: "public_institution", label: "Établissement public / Office de tourisme", starter: "tourism", register: "institutional", appType: "content", sectorSeed: "#1E5F74", menuType: "tab_bar",
    defaultFontHeading: "Source Sans 3", defaultFontBody: "Source Sans 3",
    heroPromise: { vous: "Toutes les informations pratiques", tu: "Toutes les infos pratiques" },
    sections: [
      { key: "services", title: "Informations pratiques", type: "article", icon: "info", rationale: "Horaires et services officiels.", inMainMenu: true },
      { key: "agenda", title: "Agenda", type: "event", icon: "calendar", rationale: "Événements réels à venir.", inMainMenu: true, requires: "events" },
      { key: "around", title: "À découvrir", type: "map", icon: "compass", rationale: "POI OpenStreetMap utiles autour.", inMainMenu: true, requires: "pois" },
      common.news, common.faq, common.about,
    ],
    formTitle: "Nous écrire",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Message", type: "textarea", required: true }],
    personas: [
      { name: "Visiteur", avatar: "🧭", goal: "Trouver quoi faire", targetSectionKey: "around" },
      { name: "Habitant", avatar: "🏠", goal: "Voir l'agenda", targetSectionKey: "agenda" },
      { name: "Usager", avatar: "🕘", goal: "Lire les horaires", targetSectionKey: "services" },
    ],
    pushes: [{ title: "Ce week-end", message: "Les sorties incontournables du week-end.", timingHint: "Vendredi 17h" }],
    customCode: { title: "Planificateur de visite", purpose: "Construire un itinéraire de visite selon le temps disponible." },
  },
  {
    id: "association_club", label: "Club sportif", starter: "non_profit", register: "expressive", appType: "content", sectorSeed: "#C0392B", menuType: "bold_tab_bar",
    defaultFontHeading: "Oswald", defaultFontBody: "Roboto",
    heroPromise: { vous: "Rejoignez le club !", tu: "Rejoins le club !" },
    sections: [
      { key: "agenda", title: "Matchs & entraînements", type: "event", icon: "calendar", rationale: "Calendrier des rencontres et créneaux : consulté chaque semaine par les membres.", inMainMenu: true },
      { key: "news", title: "Actus du club", type: "article", icon: "newspaper", rationale: "Résultats, vie du club.", inMainMenu: true },
      { key: "join", title: "Adhérer", type: "form", icon: "user-plus", rationale: "Pré-inscription / adhésion / bénévolat en 1 formulaire.", inMainMenu: true },
      common.gallery, common.map, common.faq, common.about,
    ],
    formTitle: "Adhésion & bénévolat",
    formFields: [
      { label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Téléphone", type: "phone", required: true },
      { label: "Catégorie / âge", type: "select", required: true }, { label: "Je souhaite", type: "select", required: true },
    ],
    personas: [
      { name: "Parent de licencié", avatar: "⚽", goal: "Voir le prochain match", targetSectionKey: "agenda" },
      { name: "Nouvel adhérent", avatar: "🙋", goal: "S'inscrire", targetSectionKey: "join" },
      { name: "Supporter", avatar: "📣", goal: "Lire les résultats", targetSectionKey: "news" },
    ],
    pushes: [{ title: "Jour de match", message: { vous: "Coup d'envoi à 15h, venez nombreux !", tu: "Coup d'envoi à 15h, viens nombreux !" }, timingHint: "Jour J, 10h" }],
    customCode: { title: "Calculateur de cotisation", purpose: "Calculer la cotisation selon l'âge, la catégorie et les réductions famille." },
  },
  {
    id: "association_culture", label: "Association culturelle / Festival", starter: "events", register: "expressive", appType: "content", sectorSeed: "#6C3FA0", menuType: "floating_tab_bar",
    defaultFontHeading: "Abril Fatface", defaultFontBody: "Work Sans",
    heroPromise: { vous: "Le programme complet dans votre poche", tu: "Tout le programme dans ta poche" },
    sections: [
      { key: "agenda", title: "Programme", type: "event", icon: "calendar", rationale: "Programme daté (PDF, site ou OpenAgenda).", inMainMenu: true },
      { key: "news", title: "Actualités", type: "article", icon: "newspaper", rationale: "Annonces et coulisses.", inMainMenu: true },
      { key: "join", title: "Adhérer / Bénévolat", type: "form", icon: "heart", rationale: "Rejoindre l'association ou devenir bénévole.", inMainMenu: true },
      common.gallery, common.map, common.faq, common.about,
    ],
    formTitle: "Adhérer ou devenir bénévole",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Je souhaite", type: "select", required: true }, { label: "Message", type: "textarea", required: false }],
    personas: [
      { name: "Festivalier", avatar: "🎟️", goal: "Voir le programme", targetSectionKey: "agenda" },
      { name: "Bénévole", avatar: "🤝", goal: "S'inscrire comme bénévole", targetSectionKey: "join" },
      { name: "Habitant curieux", avatar: "📍", goal: "Trouver le lieu", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Ça commence !", message: "Le prochain spectacle commence dans 1 heure.", timingHint: "H-1 avant chaque événement" }],
    customCode: { title: "Mon programme", purpose: "Composer son programme personnel parmi les événements." },
  },
  {
    id: "association_social", label: "Association solidaire", starter: "non_profit", register: "warm", appType: "content", sectorSeed: "#D35400", menuType: "tab_bar",
    defaultFontHeading: "Nunito", defaultFontBody: "Nunito",
    heroPromise: { vous: "Agissez avec nous", tu: "Agis avec nous" },
    sections: [
      { key: "actions", title: "Nos actions", type: "article", icon: "heart", rationale: "Missions et impact concret.", inMainMenu: true },
      { key: "join", title: "S'engager", type: "form", icon: "hand-heart", rationale: "Bénévolat, adhésion ou demande d'aide.", inMainMenu: true },
      common.events, common.news, common.map, common.faq, common.about,
    ],
    formTitle: "S'engager",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Je souhaite", type: "select", required: true }, { label: "Disponibilités", type: "textarea", required: false }],
    personas: [
      { name: "Futur bénévole", avatar: "🤝", goal: "S'engager", targetSectionKey: "join" },
      { name: "Bénéficiaire", avatar: "🏠", goal: "Trouver l'antenne locale", targetSectionKey: "map" },
      { name: "Donateur", avatar: "💛", goal: "Comprendre les actions", targetSectionKey: "actions" },
    ],
    pushes: [{ title: "Besoin de bras", message: "Nous recherchons des bénévoles ce samedi.", timingHint: "Ponctuel" }],
    customCode: { title: "Simulateur de don", purpose: "Calculer la réduction d'impôt d'un don (66 %)." },
  },
  {
    id: "education", label: "Formation / Enseignement", starter: "school", register: "neutral", appType: "content", sectorSeed: "#2E6DB4", menuType: "tab_bar",
    defaultFontHeading: "Poppins", defaultFontBody: "Open Sans",
    heroPromise: { vous: "Formez-vous, à votre rythme", tu: "Forme-toi, à ton rythme" },
    sections: [
      { key: "courses", title: "Formations", type: "article", icon: "graduation-cap", rationale: "Catalogue de formations (certifications officielles mises en avant).", inMainMenu: true },
      { key: "signup", title: "S'inscrire", type: "form", icon: "user-plus", rationale: "Pré-inscription ou demande d'information.", inMainMenu: true },
      common.events, common.news, common.map, common.faq, common.about,
    ],
    formTitle: "Pré-inscription",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Formation visée", type: "select", required: true }, { label: "Financement (CPF…)", type: "select", required: false }],
    personas: [
      { name: "Salarié en reconversion", avatar: "🎓", goal: "Voir les formations", targetSectionKey: "courses" },
      { name: "Étudiant", avatar: "📝", goal: "S'inscrire", targetSectionKey: "signup" },
      { name: "Parent", avatar: "📍", goal: "Trouver le centre", targetSectionKey: "map" },
    ],
    pushes: [{ title: "Inscriptions ouvertes", message: "Les inscriptions pour la prochaine session sont ouvertes.", timingHint: "Calendrier des sessions" }],
    customCode: { title: "Quiz d'orientation", purpose: "Recommander une formation en 4 questions." },
  },
  {
    id: "media_creator", label: "Média / Créateur", starter: "content_creator", register: "editorial", appType: "content", sectorSeed: "#8E2DE2", menuType: "floating_tab_bar",
    defaultFontHeading: "Fraunces", defaultFontBody: "Inter",
    heroPromise: { vous: "Ne manquez plus aucune publication", tu: "Ne rate plus aucune publication" },
    sections: [
      { key: "news", title: "À la une", type: "article", icon: "newspaper", rationale: "Articles synchronisés depuis le flux détecté.", inMainMenu: true },
      { key: "videos", title: "Vidéos", type: "video", icon: "play", rationale: "Chaîne vidéo détectée.", inMainMenu: true, requires: "video" },
      { key: "contact", title: "Contact", type: "form", icon: "mail", rationale: "Collaborations et partenariats.", inMainMenu: false },
      common.events, common.about,
    ],
    formTitle: "Proposer une collaboration",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Proposition", type: "textarea", required: true }],
    personas: [
      { name: "Lecteur fidèle", avatar: "📖", goal: "Lire le dernier article", targetSectionKey: "news" },
      { name: "Fan vidéo", avatar: "🎬", goal: "Voir la dernière vidéo", targetSectionKey: "videos" },
      { name: "Marque partenaire", avatar: "🤝", goal: "Proposer une collaboration", targetSectionKey: "contact" },
    ],
    pushes: [{ title: "Nouvel épisode", message: "Le nouvel épisode est en ligne !", timingHint: "À chaque publication" }],
    customCode: { title: "Quiz communauté", purpose: "Quiz interactif autour des contenus." },
  },
  {
    id: "event", label: "Événement", starter: "events", register: "playful", appType: "content", sectorSeed: "#E0475B", menuType: "floating_tab_bar",
    defaultFontHeading: "Bebas Neue", defaultFontBody: "Inter",
    heroPromise: { vous: "Le programme, les lieux, les infos", tu: "Le programme, les lieux, les infos" },
    sections: [
      { key: "agenda", title: "Programme", type: "event", icon: "calendar", rationale: "Programme daté.", inMainMenu: true },
      common.map, common.news, common.gallery, common.faq, common.about,
    ],
    formTitle: "Nous contacter",
    formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Message", type: "textarea", required: true }],
    personas: [
      { name: "Participant", avatar: "🎉", goal: "Voir le programme", targetSectionKey: "agenda" },
      { name: "Visiteur", avatar: "📍", goal: "Trouver le lieu", targetSectionKey: "map" },
      { name: "Curieux", avatar: "❓", goal: "Lire les infos pratiques", targetSectionKey: "faq" },
    ],
    pushes: [{ title: "C'est parti !", message: "Les portes ouvrent dans 30 minutes.", timingHint: "Jour J" }],
    customCode: { title: "Compte à rebours", purpose: "Compte à rebours et programme personnalisé." },
  },
];

const DEFAULT_PROFILE: BusinessProfile = {
  id: "default", label: "Activité locale", starter: "services", register: "neutral", appType: "content", sectorSeed: "#2F5D8A", menuType: "tab_bar",
  defaultFontHeading: "Poppins", defaultFontBody: "Inter",
  heroPromise: { vous: "Toutes nos informations, au même endroit", tu: "Toutes nos infos, au même endroit" },
  sections: [
    { key: "services", title: "Nos services", type: "article", icon: "star", rationale: "Présentation claire de l'offre pour le mobile.", inMainMenu: true },
    { key: "contact", title: "Nous contacter", type: "form", icon: "mail", rationale: "Prise de contact qualifiée.", inMainMenu: true },
    common.news, common.events, common.map, common.gallery, common.faq, common.about,
  ],
  formTitle: "Nous contacter",
  formFields: [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Message", type: "textarea", required: true }],
  personas: [
    { name: "Nouveau client", avatar: "🙋", goal: "Comprendre l'offre", targetSectionKey: "services" },
    { name: "Client pressé", avatar: "⏱️", goal: "Nous contacter", targetSectionKey: "contact" },
    { name: "Visiteur", avatar: "📍", goal: "Trouver l'adresse", targetSectionKey: "map" },
  ],
  pushes: [{ title: "Du nouveau", message: "Découvrez nos dernières nouveautés.", timingHint: "Mensuel" }],
  customCode: { title: "Assistant de choix", purpose: "Orienter le visiteur vers la bonne offre en 3 questions." },
};

export function getProfile(id: BusinessCategory): BusinessProfile {
  return PROFILES.find((p) => p.id === id) ?? DEFAULT_PROFILE;
}

export function allProfiles(): BusinessProfile[] {
  return [...PROFILES, DEFAULT_PROFILE];
}

/** Déduit le profil métier initial (Cercle 1) depuis NAF + nature juridique + profil choisi. */
export function detectBusinessCategory(e: Pick<EntityCandidate, "kind" | "nafCode" | "nafSection" | "collectivityLevel" | "displayName" | "legalNature">, text = ""): BusinessCategory {
  const naf = (e.nafCode ?? "").toUpperCase();
  const hay = `${e.displayName} ${text}`.toLowerCase();
  if (e.kind === "public_body") {
    if (e.collectivityLevel || /^84\.11/.test(naf) || /commune|mairie|ville de/.test(hay)) return /office|tourisme/.test(hay) ? "public_institution" : "municipality";
    return "public_institution";
  }
  if (e.kind === "association") {
    if (/^93\.1/.test(naf) || /club|sport|football|rugby|basket|tennis|nautique|judo|handball|cyclis|athl/.test(hay)) return "association_club";
    if (/^90|^91|^85\.52/.test(naf) || /festival|culture|théâtre|theatre|musique|danse|cinéma|art|patrimoine/.test(hay)) return "association_culture";
    if (/^85/.test(naf)) return "education";
    return "association_social";
  }
  if (/^56\.10|^56\.30/.test(naf)) return "restaurant";
  if (/^56\.21|^10\.71|^47\.24/.test(naf) || /boulang|pâtiss|patiss/.test(hay)) return "bakery";
  if (/^47\.(11|2)|^10\.|^11\.|^01\./.test(naf)) return "food_shop";
  if (/^47\.91/.test(naf)) return "ecommerce";
  if (/^47/.test(naf)) return "retail_shop";
  if (/^55|^79/.test(naf)) return "hotel_tourism";
  if (/^43|^45\.2|^95|^81\.2|^33/.test(naf)) return "service_artisan";
  if (/^96\.0[24]|^93\.13/.test(naf)) return "beauty_wellness";
  if (/^86|^75/.test(naf)) return "health";
  if (/^58\.2|^62|^63/.test(naf)) return "tech_digital";
  if (/^58\.1|^59|^60/.test(naf)) return "media_creator";
  if (/^69|^70|^71|^73|^74|^68/.test(naf)) return "professional_services";
  if (/^85/.test(naf)) return "education";
  if (/^90|^93\.2/.test(naf)) return "event";
  if (e.kind === "custom") {
    if (/restaurant|bistro|pizzeria|brasserie/.test(hay)) return "restaurant";
    if (/festival|concert|salon|événement|evenement/.test(hay)) return "event";
    if (/podcast|youtube|blog|média|media|newsletter|créat/.test(hay)) return "media_creator";
    if (/boutique|shop|e-commerce/.test(hay)) return "ecommerce";
  }
  return "default";
}

export function resolveCopy(copy: Copy, addressForm: "vous" | "tu" | "neutral"): string {
  if (typeof copy === "string") return copy;
  return addressForm === "tu" ? copy.tu : copy.vous;
}

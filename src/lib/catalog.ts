import fs from "node:fs";
import path from "node:path";
import type { MenuItem, RestaurantInfo, ServerMenuItem, SessionInfo } from "./types";

export const RESTAURANTS: RestaurantInfo[] = [
  {
    id: "sucre-sale",
    nom: "Sucré Salé",
    quartier: "220 Logements, Yamoussoukro",
    telephone: "+225 07 07 82 30 01",
    frais_livraison_solo_fcfa: 1000,
  },
  {
    id: "epi-dor",
    nom: "L'Épi d'Or",
    quartier: "Commerce / Petit Bouaké, Yamoussoukro",
    telephone: "+225 07 07 78 27 28",
    frais_livraison_solo_fcfa: 1000,
  },
];

export interface VipLeadEntry {
  telephone: string;
  site: string;
  annee: string;
  segment: string;
}

/** Parser CSV RFC 4180 minimal (gère guillemets, virgules et retours à la ligne dans les champs). */
export function parseCsv(content: string): Record<string, string>[] {
  const clean = content.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(field);
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? "").trim();
    });
    return obj;
  });
}

export function normalizePhone(raw: string): string {
  let digits = (raw || "").replace(/\D+/g, "");
  if (digits.startsWith("00225") && digits.length === 15) {
    digits = digits.slice(5);
  } else if (digits.startsWith("225") && digits.length === 13) {
    digits = digits.slice(3);
  }
  return digits;
}

export function isValidIvorianPhone(raw: string): boolean {
  const digits = normalizePhone(raw);
  return /^0\d{9}$/.test(digits);
}

export function imageForItem(categorie: string, plat: string): string {
  const cat = categorie.toLowerCase();
  const p = plat.toLowerCase();
  if (cat.includes("burger") || p.includes("burger")) return "/images/menu/burger.jpg";
  if (cat.includes("pizza")) return "/images/menu/pizza.jpg";
  if (cat.includes("dessert") || cat.includes("glace") || p.includes("crêpe") || p.includes("crepe")) {
    return "/images/menu/desserts-glaces.jpg";
  }
  if (cat.includes("boisson") || cat.includes("jus") || cat.includes("cocktail")) {
    return "/images/menu/boissons-jus.jpg";
  }
  if (
    cat.includes("club") ||
    cat.includes("manakish") ||
    cat.includes("manaïche") ||
    cat.includes("libanaise") ||
    cat.includes("petit")
  ) {
    return "/images/menu/club-manakish.jpg";
  }
  if (cat.includes("sandwich") || cat.includes("chawarma") || p.includes("chawarma")) {
    return "/images/menu/shawarma.jpg";
  }
  if (cat.includes("poulet") || p.includes("poulet") || p.includes("crispy")) {
    return "/images/menu/poulet.jpg";
  }
  return "/images/menu/grillades-plats.jpg";
}

const STAR_IDS = new Set([
  "ss-chawarma-poulet",
  "ss-chawarma-viande",
  "ss-chawarma-turc",
  "ss-sandwich-crispy",
  "ss-chicken-burger",
  "ss-hamburger-simple",
  "ss-pizza-margherita-petite",
  "ss-pizza-royale-petite",
  "ss-1-2-poulet-grille",
  "ss-poisson-grille-plus-attieke",
  "edo-chawarma-poulet",
  "edo-chawarma-viande",
  "edo-chawarma-melange",
  "edo-sandwich-crispy",
  "edo-chicken-burger",
  "edo-hamburger-viande",
  "edo-demi-poulet-roti-plus-frites",
  "edo-manaiche-fromage",
]);

let cachedMenu: ServerMenuItem[] | null = null;
let cachedVipMap: Map<string, VipLeadEntry> | null = null;

export function getServerCatalog(): ServerMenuItem[] {
  if (cachedMenu) return cachedMenu;
  const csvPath = path.join(process.cwd(), "data", "menu_revolux_v0.csv");
  const content = fs.readFileSync(csvPath, "utf-8");
  const rows = parseCsv(content);
  cachedMenu = rows.map((r) => {
    const restaurantId = r.restaurant === "Sucré Salé" ? "sucre-sale" : "epi-dor";
    const isUpsell = r.is_upsell === "true";
    const prixResto = Number.parseInt(r.prix_resto_fcfa, 10);
    const commission = Number.parseInt(r.commission_fcfa, 10);
    const prixClient = Number.parseInt(r.prix_client_fcfa, 10);
    return {
      id: r.id,
      restaurant_id: restaurantId,
      restaurant: r.restaurant,
      categorie: r.categorie,
      plat: r.plat,
      variante: r.variante || "Standard",
      description: r.description || "",
      image_url: imageForItem(r.categorie, r.plat),
      prix_resto_fcfa: prixResto,
      commission_fcfa: commission,
      prix_client_fcfa: prixClient,
      is_upsell: isUpsell,
      is_star: STAR_IDS.has(r.id),
      disponible: r.disponible !== "false",
    };
  });
  return cachedMenu;
}

export function getPublicCatalog(): MenuItem[] {
  return getServerCatalog()
    .filter((item) => item.disponible)
    .map((item) => {
      const publicItem: MenuItem = {
        id: item.id,
        restaurant_id: item.restaurant_id,
        restaurant: item.restaurant,
        categorie: item.categorie,
        plat: item.plat,
        variante: item.variante,
        description: item.description,
        image_url: item.image_url,
        prix_client_fcfa: item.prix_client_fcfa,
        is_upsell: item.is_upsell,
        is_star: item.is_star,
        disponible: item.disponible,
      };
      return publicItem;
    });
}

export function getVipMap(): Map<string, VipLeadEntry> {
  if (cachedVipMap) return cachedVipMap;
  const csvPath = path.join(process.cwd(), "data", "leads_vip_47.csv");
  const content = fs.readFileSync(csvPath, "utf-8");
  const rows = parseCsv(content);
  const map = new Map<string, VipLeadEntry>();
  for (const r of rows) {
    const tel = normalizePhone(r.telephone);
    if (tel) {
      map.set(tel, {
        telephone: tel,
        site: r.site || "INP Sud",
        annee: r.annee || "",
        segment: r.segment || "C",
      });
    }
  }
  cachedVipMap = map;
  return cachedVipMap;
}

/** Calcule le prochain vendredi 18h00 (GMT / Abidjan UTC+0) comme coupure de la tournée du week-end. */
export function getActiveSession(): SessionInfo {
  const now = new Date();
  // Côte d'Ivoire = UTC+0 toute l'année
  const day = now.getUTCDay(); // 0=dim ... 5=ven ... 6=sam
  let daysUntilFriday = (5 - day + 7) % 7;
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 18, 0, 0));
  if (daysUntilFriday === 0 && now.getTime() >= cutoff.getTime()) {
    daysUntilFriday = 7;
  }
  cutoff.setUTCDate(cutoff.getUTCDate() + daysUntilFriday);

  return {
    id: "wk-lancement-v0",
    titre: "Tournée Week-end #1",
    site_cible: "INP Sud",
    date_livraison: "Ce week-end",
    cutoff_at: cutoff.toISOString(),
    statut: "ouverte",
  };
}

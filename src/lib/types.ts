export type OrderStatus = "en_attente" | "validee" | "livree" | "refusee";

export type RestaurantId = "sucre-sale" | "epi-dor";

export interface RestaurantInfo {
  id: RestaurantId;
  nom: string;
  quartier: string;
  telephone: string;
  frais_livraison_solo_fcfa: number;
}

/** Item exposé côté client (sans prix_resto_fcfa ni commission_fcfa). */
export interface MenuItem {
  id: string;
  restaurant_id: RestaurantId;
  restaurant: string;
  categorie: string;
  plat: string;
  variante: string;
  description: string;
  image_url: string;
  prix_client_fcfa: number;
  is_upsell: boolean;
  is_star: boolean;
  disponible: boolean;
}

/** Item complet côté serveur (jamais envoyé brut au client). */
export interface ServerMenuItem extends MenuItem {
  prix_resto_fcfa: number;
  commission_fcfa: number;
}

export interface SessionInfo {
  id: string;
  titre: string;
  site_cible: string;
  date_livraison: string;
  cutoff_at: string;
  statut: "ouverte" | "fermee" | "livree";
}

export interface UserProfile {
  telephone: string;
  nom_prenom: string;
  site: string;
  chambre: string;
  is_vip: boolean;
  segment: string | null;
  nb_commandes_validees: number;
  first_delivery_free: boolean;
}

export interface CartItem {
  id: string;
  quantite: number;
}

export interface OrderItemLine {
  id: string;
  restaurant: string;
  plat: string;
  variante: string;
  quantite: number;
  prix_unitaire_fcfa: number;
  total_ligne_fcfa: number;
}

export interface OrderRecord {
  id: string;
  reference: string;
  session_id: string;
  telephone: string;
  nom_prenom: string;
  site: string;
  chambre: string;
  items: OrderItemLine[];
  sous_total_fcfa: number;
  frais_livraison_fcfa: number;
  livraison_offerte_vip: boolean;
  total_fcfa: number;
  wave_tx_id: string;
  capture_url: string;
  note: string;
  motif_refus?: string | null;
  statut: OrderStatus;
  created_at: string;
}

export const INP_SITES = [
  "INP Sud",
  "INP Centre",
  "INP Nord",
  "Hors campus (en ville)",
] as const;

export const DELIVERY_FEE_FCFA = 500;
export const DEFAULT_WAVE_URL = "https://pay.wave.com/m/M_ci_wzNbs8yP9xJO/c/ci/";

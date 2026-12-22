#!/usr/bin/env python3
"""Génère supabase/schema.sql et supabase/seed_vip.sql à partir des CSV du projet."""

import csv
from pathlib import Path
import re

APP_DIR = Path("/home/daniel/.gemini/antigravity/scratch/revolux-app")
MENU_CSV = APP_DIR / "data" / "menu_revolux_v0.csv"
LEADS_CSV = APP_DIR / "data" / "leads_vip_47.csv"
SCHEMA_SQL = APP_DIR / "supabase" / "schema.sql"
SEED_SQL = APP_DIR / "supabase" / "seed_vip.sql"


def sql_str(value: str | None) -> str:
    if value is None:
        return "NULL"
    cleaned = str(value).replace("'", "''")
    return f"'{cleaned}'"


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw or "")
    if digits.startswith("00225") and len(digits) == 15:
        digits = digits[5:]
    elif digits.startswith("225") and len(digits) == 13:
        digits = digits[3:]
    return digits


def image_for_item(categorie: str, plat: str) -> str:
    cat = categorie.lower()
    p = plat.lower()
    if "burger" in cat or "burger" in p:
        return "/images/menu/burger.jpg"
    if "pizza" in cat:
        return "/images/menu/pizza.jpg"
    if "dessert" in cat or "glace" in cat or "crêpe" in p or "crepe" in p:
        return "/images/menu/desserts-glaces.jpg"
    if "boisson" in cat or "jus" in cat or "cocktail" in cat:
        return "/images/menu/boissons-jus.jpg"
    if "club" in cat or "manakish" in cat or "manaïche" in cat or "libanaise" in cat or "petit" in cat:
        return "/images/menu/club-manakish.jpg"
    if "sandwich" in cat or "chawarma" in cat or "chawarma" in p:
        return "/images/menu/shawarma.jpg"
    if "poulet" in cat or "poulet" in p or "crispy" in p:
        return "/images/menu/poulet.jpg"
    return "/images/menu/grillades-plats.jpg"


def write_schema():
    ddl = """-- ============================================================================
-- REVOLUX V0 — Schéma Supabase PostgreSQL (5 tables + RLS + Verrous anti-fraude)
-- À coller dans Supabase > SQL Editor > New Query > Run
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Restaurants partenaires
create table if not exists public.restaurants (
  id text primary key,
  nom text not null unique,
  quartier text not null,
  telephone text not null,
  frais_livraison_solo_fcfa integer not null default 1000,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. Catalogue complet (prix_resto_fcfa et commission_fcfa restent protégés côté serveur/admin)
create table if not exists public.plats (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  restaurant text not null,
  categorie text not null,
  plat text not null,
  variante text not null default 'Standard',
  description text not null default '',
  image_url text not null,
  prix_resto_fcfa integer not null check (prix_resto_fcfa >= 0),
  commission_fcfa integer not null default 500 check (commission_fcfa >= 0),
  prix_client_fcfa integer not null check (prix_client_fcfa = prix_resto_fcfa + commission_fcfa),
  is_upsell boolean not null default false,
  disponible boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_plats_restaurant on public.plats(restaurant_id);
create index if not exists idx_plats_categorie on public.plats(categorie);

-- 3. Sessions de commande groupée du week-end
create table if not exists public.sessions_commande (
  id text primary key,
  titre text not null,
  site_cible text not null default 'INP Sud',
  date_livraison text not null,
  cutoff_at timestamptz not null,
  statut text not null default 'ouverte' check (statut in ('ouverte', 'fermee', 'livree')),
  seuil_minimum integer not null default 10, -- interne admin uniquement (jamais exposé publiquement)
  created_at timestamptz not null default now()
);

-- 4. Clients & Fondateurs VIP (pré-chargé avec les 47 leads du sondage INP-HB)
create table if not exists public.clients_vip (
  telephone text primary key,
  nom_prenom text,
  site text not null default 'INP Sud',
  chambre text,
  annee text,
  segment text check (segment in ('A', 'B', 'C') or segment is null),
  is_vip boolean not null default false,
  nb_commandes_validees integer not null default 0 check (nb_commandes_validees >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Commandes (Verrou 1 : wave_tx_id unique | Verrou 3 : prix recalculés côté serveur)
create table if not exists public.commandes (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  session_id text not null references public.sessions_commande(id),
  telephone text not null references public.clients_vip(telephone),
  nom_prenom text not null,
  site text not null,
  chambre text not null,
  items_json jsonb not null,
  sous_total_fcfa integer not null check (sous_total_fcfa > 0),
  frais_livraison_fcfa integer not null check (frais_livraison_fcfa in (0, 500)),
  livraison_offerte_vip boolean not null default false,
  total_fcfa integer not null check (total_fcfa = sous_total_fcfa + frais_livraison_fcfa),
  wave_tx_id text not null,
  capture_url text not null,
  note text not null default '',
  motif_refus text not null default '',
  statut text not null default 'en_attente' check (statut in ('en_attente', 'validee', 'livree', 'refusee')),
  created_at timestamptz not null default now()
);

-- Verrou 1 : interdiction stricte de réutiliser un identifiant de transaction Wave
create unique index if not exists uq_commandes_wave_tx_id on public.commandes (upper(btrim(wave_tx_id)));
create index if not exists idx_commandes_telephone on public.commandes(telephone);
create index if not exists idx_commandes_session on public.commandes(session_id);

-- ============================================================================
-- Row Level Security (RLS)
-- Toutes les écritures passent par les routes API Next.js avec SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================================
alter table public.restaurants enable row level security;
alter table public.plats enable row level security;
alter table public.sessions_commande enable row level security;
alter table public.clients_vip enable row level security;
alter table public.commandes enable row level security;

-- Lecture publique uniquement sur les restaurants actifs et les plats disponibles
-- (les colonnes prix_resto_fcfa et commission_fcfa ne sont jamais renvoyées par /api/menu)
drop policy if exists "restaurants_read_public" on public.restaurants;
create policy "restaurants_read_public"
  on public.restaurants for select
  using (actif = true);

drop policy if exists "plats_read_public" on public.plats;
create policy "plats_read_public"
  on public.plats for select
  using (disponible = true);

drop policy if exists "sessions_read_public" on public.sessions_commande;
create policy "sessions_read_public"
  on public.sessions_commande for select
  using (statut = 'ouverte');

-- clients_vip et commandes : aucune policy publique directe (accès contrôlé par les API serveur).

-- Permissions PostgreSQL explicites (requis sur les nouveaux projets Supabase)
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select on public.restaurants, public.plats, public.sessions_commande to anon, authenticated;

-- ============================================================================
-- Note Storage Bucket (à créer manuellement dans Supabase > Storage)
-- 1. Nom du bucket : captures-wave
-- 2. Public : OFF (bucket privé — les admins accèdent via signed URL)
-- 3. Taille max : 5 MB | Types MIME : image/jpeg, image/png, image/webp
-- ============================================================================
"""
    SCHEMA_SQL.write_text(ddl, encoding="utf-8")


def write_seed():
    lines = [
        "-- ============================================================================",
        "-- REVOLUX V0 — Données initiales (2 restos, 264 plats, 47 VIP, 1 session)",
        "-- Exécuter APRÈS supabase/schema.sql",
        "-- ============================================================================",
        "",
        "insert into public.restaurants (id, nom, quartier, telephone, frais_livraison_solo_fcfa, actif)",
        "values",
        "  ('sucre-sale', 'Sucré Salé', '220 Logements, Yamoussoukro', '+225 07 07 82 30 01', 1000, true),",
        "  ('epi-dor', 'L''Épi d''Or', 'Commerce / Petit Bouaké, Yamoussoukro', '+225 07 07 78 27 28', 1000, true)",
        "on conflict (id) do update set",
        "  nom = excluded.nom,",
        "  quartier = excluded.quartier,",
        "  telephone = excluded.telephone;",
        "",
        "insert into public.sessions_commande (id, titre, site_cible, date_livraison, cutoff_at, statut, seuil_minimum)",
        "values",
        "  ('wk-lancement-v0', 'Tournée Week-end #1', 'INP Sud', 'Ce week-end (samedi soir)', now() + interval '4 days', 'ouverte', 10)",
        "on conflict (id) do nothing;",
        "",
        "-- Catalogue complet (264 articles — commission +500 F déjà incluse dans prix_client_fcfa)",
    ]

    with MENU_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        menu_rows = list(csv.DictReader(f))

    values_menu = []
    for r in menu_rows:
        rid = "sucre-sale" if r["restaurant"] == "Sucré Salé" else "epi-dor"
        img = image_for_item(r["categorie"], r["plat"])
        values_menu.append(
            f"  ({sql_str(r['id'])}, {sql_str(rid)}, {sql_str(r['restaurant'])}, {sql_str(r['categorie'])}, "
            f"{sql_str(r['plat'])}, {sql_str(r['variante'])}, {sql_str(r['description'])}, {sql_str(img)}, "
            f"{int(r['prix_resto_fcfa'])}, {int(r['commission_fcfa'])}, {int(r['prix_client_fcfa'])}, "
            f"{'true' if r['is_upsell'] == 'true' else 'false'}, {'true' if r['disponible'] == 'true' else 'false'})"
        )

    lines.append(
        "insert into public.plats (id, restaurant_id, restaurant, categorie, plat, variante, description, image_url, prix_resto_fcfa, commission_fcfa, prix_client_fcfa, is_upsell, disponible)"
    )
    lines.append("values")
    lines.append(",\n".join(values_menu))
    lines.append("on conflict (id) do update set")
    lines.append("  prix_resto_fcfa = excluded.prix_resto_fcfa,")
    lines.append("  commission_fcfa = excluded.commission_fcfa,")
    lines.append("  prix_client_fcfa = excluded.prix_client_fcfa,")
    lines.append("  description = excluded.description,")
    lines.append("  image_url = excluded.image_url;")
    lines.append("")
    lines.append("-- 47 Membres Fondateurs VIP (issus du sondage INP-HB)")

    with LEADS_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        vip_rows = list(csv.DictReader(f))

    values_vip = []
    for r in vip_rows:
        tel = normalize_phone(r["telephone"])
        seg = r["segment"] if r["segment"] in ("A", "B", "C") else None
        values_vip.append(
            f"  ({sql_str(tel)}, NULL, {sql_str(r['site'])}, NULL, {sql_str(r['annee'])}, {sql_str(seg)}, true, 0)"
        )

    lines.append(
        "insert into public.clients_vip (telephone, nom_prenom, site, chambre, annee, segment, is_vip, nb_commandes_validees)"
    )
    lines.append("values")
    lines.append(",\n".join(values_vip))
    lines.append("on conflict (telephone) do update set")
    lines.append("  is_vip = true,")
    lines.append("  segment = excluded.segment,")
    lines.append("  annee = excluded.annee;")
    lines.append("")

    SEED_SQL.write_text("\n".join(lines), encoding="utf-8")
    print(f"Schema écrit : {SCHEMA_SQL}")
    print(f"Seed écrit : {SEED_SQL} ({len(menu_rows)} plats, {len(vip_rows)} VIP)")


if __name__ == "__main__":
    write_schema()
    write_seed()

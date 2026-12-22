-- ============================================================================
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

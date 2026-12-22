# Revolux — V0

Application web mobile-first de commandes groupées du week-end entre les restaurants partenaires de Yamoussoukro (**Sucré Salé**, **L'Épi d'Or**) et le campus **INP-HB** (livrées en chambre).

Projet porté par **Data Corporation — Section Programmation** (INP-HB).

---

## Fonctionnalités

- **Catalogue complet (`264` articles)** : recherche instantanée, filtres par restaurant et catégorie, sélection *Stars du campus*, cartes style Polaroid scotchées et visuels culinaires cohérents.
- **Splash intro synchronisée au chargement** (`public/intro-splash.mp4`, `4,2 s`, fond `#EFECD9`) : précharge le menu et les 8 photos en parallèle.
- **Onboarding & détection VIP automatique** : reconnaissance des **47 membres fondateurs** (1re livraison en chambre offerte : `0 F` au lieu de `500 F`).
- **Panier & paiement Wave sécurisé** :
  - Recalcul intégral des prix côté serveur (Verrou 3 : aucun prix client n'est fait confiance).
  - Unicité stricte de `wave_tx_id` (Verrou 1 : doublon bloqué en `HTTP 409`).
  - Capture d'écran du reçu Wave obligatoire (upload dans le bucket privé `captures-wave`).
- **Espace `Profil`** : coordonnées modifiables, **Carte Tampon (`0/3 → 3/3`)**, suivi des commandes et **alerte visuelle immédiate** en cas de refus (avec motif exact + contact WhatsApp support).
- **Dashboard `/admin`** (protégé par `ADMIN_PIN` + cookie `HttpOnly` signé HMAC-SHA256) :
  - Visualisation des captures Wave en plein écran (URLs signées temporaires 1 h).
  - Machine à états stricte : `Valider (+1 tampon)` · `Refuser` (avec motif obligatoire + motifs rapides) · `Marquer livrée` · `En attente` · `Supprimer` (base + capture Storage + réajustement tampon).
  - Onglet **Cuisine & Restos** : total des plats validés par restaurant, montant exact à reverser (`prix_resto_fcfa`), marge nette Revolux, et copie en 1 clic pour WhatsApp.

---

## Stack technique

- **Frontend / Fullstack** : Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4
- **Animations** : GSAP + `@gsap/react` (`useGSAP` scopé + `prefers-reduced-motion`)
- **Base de données & Storage** : Supabase PostgreSQL + bucket privé `captures-wave` (avec bascule automatique en **Mode Démo** JSON local si `.env.local` n'est pas configuré)
- **Paiement** : Wave (lien marchand + preuve par capture + ID de transaction)
- **Hébergement cible** : Vercel

---

## Arborescence

```text
revolux-app/
├── data/
│   ├── menu_revolux_v0.csv      # Source officielle des 264 plats (prix resto + 500 F commission)
│   └── leads_vip_47.csv         # 47 numéros fondateurs (dépôt privé uniquement)
├── public/
│   ├── brand/                   # Logos SVGs, scotch, surlignage, doodles
│   ├── fonts/                   # Caprasimo, Plus Jakarta Sans, Caveat (TTF locaux)
│   ├── images/menu/             # 8 photos culinaires éditoriales
│   └── intro-splash.mp4         # Intro splash (4,2 s, faststart)
├── scripts/
│   └── generate_supabase_seed.py # Régénère schema.sql et seed_vip.sql depuis les CSV
├── supabase/
│   ├── schema.sql               # DDL 5 tables + RLS + index unique + GRANT
│   └── seed_vip.sql             # 2 restos, 264 plats, 47 VIP, 1 session
└── src/
    ├── app/
    │   ├── admin/page.tsx       # Interface admin (/admin)
    │   ├── api/                 # Routes API serveur (/menu, /profile, /orders, /admin/*)
    │   ├── icon.svg             # Favicon Revolux
    │   ├── globals.css          # Palette Braise & polices locales
    │   └── page.tsx             # Page principale
    ├── components/              # RevoluxApp, SplashIntro, OnboardingModal, DishCard, BottomDock, CartDrawer, ProfileView, AdminDashboard
    └── lib/                     # types.ts, catalog.ts, supabase.ts, admin-auth.ts
```

> **Confidentialité** : ce dépôt doit rester **privé** car `data/leads_vip_47.csv` et `supabase/seed_vip.sql` contiennent les numéros WhatsApp des 47 répondants fondateurs.

---

## Lancement en local

```bash
npm install
cp .env.example .env.local
npm run dev
```

- L'app est accessible sur `http://localhost:3000` (et `/admin` sur `http://localhost:3000/admin`).
- **Mode Démo automatique** : sans clés Supabase dans `.env.local`, les données sont stockées localement dans `/tmp/revolux-demo-db.json` (264 plats et 47 VIP préchargés).

---

## Configuration Supabase

1. Crée un projet gratuit sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, exécute dans l'ordre :
   - `supabase/schema.sql` *(inclut les politiques RLS et les droits `GRANT` pour `service_role` / `anon` / `authenticated`)*
   - `supabase/seed_vip.sql` *(2 restos, 264 plats, 47 VIP, 1 session)*
3. Dans **Storage**, crée un bucket nommé **`captures-wave`** avec **Public bucket = OFF** (`max 5 MB`, `image/jpeg,image/png,image/webp`).
4. Dans **Project Settings → API Keys**, récupère :
   - L'URL du projet (`https://<ref>.supabase.co`)
   - La **Publishable key** (`sb_publishable_...`)
   - La **Secret key** (`sb_secret_...`)
5. Remplis `.env.local`, puis redémarre `npm run dev` et vérifie `http://localhost:3000/api/menu` : la réponse doit commencer par `"mode":"supabase"`.

*(Si tu avais créé la table `commandes` avant la colonne `motif_refus`, exécute : `alter table public.commandes add column if not exists motif_refus text not null default '';`)*

---

## Déploiement sur Vercel

1. Connecte ce dépôt GitHub **privé** dans [vercel.com](https://vercel.com) → **Add New Project**.
2. Garde les réglages détectés automatiquement par Vercel (**Framework Preset : Next.js**, `npm run build`).
3. Dans **Settings → Environment Variables**, ajoute exactement ces **6 variables** (pour *Production* et *Preview*) :

| Variable | Valeur | Visibilité |
|---|---|---|
| `NEXT_PUBLIC_WAVE_PAYMENT_URL` | `https://pay.wave.com/m/M_ci_wzNbs8yP9xJO/c/ci/` | Publique |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | `0170143777` | Publique |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ton-projet>.supabase.co` | Publique |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Ta clé `sb_publishable_...` | Publique |
| `SUPABASE_SERVICE_ROLE_KEY` | Ta clé `sb_secret_...` | **Secrète serveur** |
| `ADMIN_PIN` | Ton vrai code PIN admin (ne laisse pas `2026` en prod !) | **Secrète serveur** |

4. Clique **Deploy**.
5. Vérifie après déploiement :
   - `https://<ton-domaine>.vercel.app/api/menu` affiche `"mode":"supabase"`.
   - `https://<ton-domaine>.vercel.app/admin` demande ton nouveau `ADMIN_PIN`.

> **Sécurité** : ne préfixe **jamais** `SUPABASE_SERVICE_ROLE_KEY` ni `ADMIN_PIN` par `NEXT_PUBLIC_`. Tout ce qui commence par `NEXT_PUBLIC_` est embarqué dans le JavaScript téléchargé par les clients.

---

## Mettre à jour les prix ou les plats

1. Modifie `data/menu_revolux_v0.csv` (la colonne `prix_client_fcfa` = `prix_resto_fcfa + commission_fcfa`).
2. Régénère les fichiers SQL :
   ```bash
   python3 scripts/generate_supabase_seed.py
   ```
3. Exécute le nouveau `supabase/seed_vip.sql` dans **Supabase → SQL Editor** (les `on conflict (id) do update` mettent à jour les prix sans casser l'historique des commandes).

---

## Commandes utiles

```bash
npm run dev      # Serveur de développement (port 3000)
npm run build    # Compilation TypeScript & production Next.js
npm run start    # Lancement du build production en local
npm run lint     # Vérification ESLint
```

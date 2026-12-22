"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Lock,
  LogOut,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { OrderRecord, OrderStatus } from "@/lib/types";
import { formatFcfa } from "./DishCard";

interface AdminOrderView extends OrderRecord {
  signed_capture_url: string | null;
}

interface AdminKpis {
  total_commandes: number;
  en_attente: number;
  validees: number;
  livrees: number;
  total_encaisse_fcfa: number;
  a_payer_restos_fcfa: number;
  commissions_fcfa: number;
  livraisons_fcfa: number;
  marge_nette_fcfa: number;
}

interface KitchenDishRecap {
  id: string;
  plat: string;
  variante: string;
  quantite: number;
  prix_resto_unitaire: number;
  total_resto_fcfa: number;
}

interface RestaurantRecap {
  restaurant: string;
  telephone: string;
  total_articles: number;
  a_payer_resto_fcfa: number;
  commission_fcfa: number;
  plats: KitchenDishRecap[];
}

const STATUS_BADGE: Record<OrderStatus, { label: string; cls: string }> = {
  en_attente: { label: "En attente", cls: "border-[#EAB308] bg-[#EAB308]/25 text-[#1C1917]" },
  validee: { label: "Validée", cls: "border-[#15803D]/40 bg-[#15803D]/15 text-[#14532D]" },
  livree: { label: "Livrée", cls: "border-[#1C1917] bg-[#1C1917] text-[#FFFDF9]" },
  refusee: { label: "Refusée", cls: "border-[#D94826]/40 bg-[#D94826]/15 text-[#9F2C14]" },
};

function waPhone(raw: string): string {
  const digits = (raw || "").replace(/\D+/g, "");
  if (digits.startsWith("225")) return digits;
  return `225${digits}`;
}

const QUICK_REFUS_MOTIFS = [
  "Capture illisible",
  "Montant inexact",
  "Paiement Wave non reçu",
  "Doublon / erreur",
];

function buildStudentWaLink(order: AdminOrderView): string {
  let msg = `Salut ${order.nom_prenom || ""} ! Concernant ta commande Revolux ${order.reference} (${formatFcfa(order.total_fcfa)})`;
  if (order.statut === "validee") {
    msg += ` : ton paiement Wave (${order.wave_tx_id}) est bien validé ! Livraison prévue ce week-end (${order.site}, ${order.chambre}).`;
  } else if (order.statut === "livree") {
    msg += ` : merci d'avoir commandé avec Revolux ! Dis-nous si tout était bon.`;
  } else if (order.statut === "refusee") {
    const reason = order.motif_refus ? ` Motif : ${order.motif_refus}.` : "";
    msg += ` : nous n'avons pas pu valider ton paiement Wave (${order.wave_tx_id}).${reason} Réponds-nous ici pour régulariser.`;
  } else {
    msg += ` : nous sommes en train de vérifier ton paiement Wave (${order.wave_tx_id}).`;
  }
  return `https://wa.me/${waPhone(order.telephone)}?text=${encodeURIComponent(msg)}`;
}

function buildRestoSummaryText(recap: RestaurantRecap): string {
  const lines = [
    `Bonjour ${recap.restaurant}, voici la commande groupée Revolux (INP-HB) du week-end :`,
    "",
    ...recap.plats.map(
      (p) =>
        `• ${p.quantite}× ${p.plat}${p.variante !== "Standard" ? ` (${p.variante})` : ""} — ${formatFcfa(p.total_resto_fcfa)}`
    ),
    "",
    `Total articles : ${recap.total_articles}`,
    `Total à régler au restaurant : ${formatFcfa(recap.a_payer_resto_fcfa)}`,
  ];
  return lines.join("\n");
}

export function AdminDashboard() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [mode, setMode] = useState<string>("demo");
  const [kpis, setKpis] = useState<AdminKpis | null>(null);
  const [orders, setOrders] = useState<AdminOrderView[]>([]);
  const [cuisine, setCuisine] = useState<RestaurantRecap[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [tab, setTab] = useState<"commandes" | "cuisine">("commandes");
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [refusingId, setRefusingId] = useState<string | null>(null);
  const [refusMotif, setRefusMotif] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; ref: string } | null>(null);
  const [copiedResto, setCopiedResto] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const res = await fetch("/api/admin/orders", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setDataError(data.error || "Impossible de charger les commandes.");
        return;
      }
      setMode(data.mode || "demo");
      setKpis(data.kpis);
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setCuisine(Array.isArray(data.cuisine) ? data.cuisine : []);
    } catch {
      setDataError("Erreur réseau lors du chargement.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const ok = Boolean(d.authenticated);
        setAuthenticated(ok);
        if (ok) loadOrders();
      })
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthChecked(true));
  }, [loadOrders]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Code PIN refusé.");
        return;
      }
      setAuthenticated(true);
      setPin("");
      loadOrders();
    } catch {
      setAuthError("Connexion impossible.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setOrders([]);
    setCuisine([]);
    setKpis(null);
  }

  async function handleUpdateStatus(
    orderId: string,
    statut: OrderStatus,
    motifRefus?: string
  ) {
    setUpdatingId(orderId);
    setDataError(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statut,
          ...(statut === "refusee" ? { motif_refus: (motifRefus || "").trim() } : {}),
        }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setDataError(data.error || "Mise à jour impossible.");
        return;
      }
      setRefusingId(null);
      setRefusMotif("");
      await loadOrders();
    } catch {
      setDataError("Erreur réseau lors de la mise à jour.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDeleteOrder(orderId: string) {
    setUpdatingId(orderId);
    setDataError(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, { method: "DELETE" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setDataError(data.error || "Suppression impossible.");
        return;
      }
      setConfirmDeleteId(null);
      await loadOrders();
    } catch {
      setDataError("Erreur réseau lors de la suppression.");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleCopyCuisine(recap: RestaurantRecap) {
    try {
      await navigator.clipboard.writeText(buildRestoSummaryText(recap));
      setCopiedResto(recap.restaurant);
      window.setTimeout(() => {
        setCopiedResto((curr) => (curr === recap.restaurant ? null : curr));
      }, 2200);
    } catch {
      setDataError("Impossible de copier dans le presse-papiers.");
    }
  }

  const filteredOrders =
    statusFilter === "all" ? orders : orders.filter((o) => o.statut === statusFilter);

  if (!authChecked) {
    return (
      <div className="paper-surface flex min-h-screen items-center justify-center p-4">
        <p className="text-[14px] font-semibold text-[#57534E]">Vérification de session…</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="paper-surface flex min-h-screen items-center justify-center p-4">
        <div className="card-paper relative w-full max-w-[380px] rounded-2xl p-6">
          <div className="flex items-center justify-between gap-2">
            <Image
              src="/brand/revolux-logo-principal.svg"
              alt="Revolux"
              width={130}
              height={28}
              className="h-[26px] w-auto"
            />
            <span className="rounded-full border border-[#1C1917] bg-[#EAB308] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1C1917]">
              Admin
            </span>
          </div>

          <h1 className="font-display mt-5 text-[24px] text-[#1C1917]">
            Validation des paiements
          </h1>
          <p className="mt-1 text-[13px] text-[#57534E]">
            Entre ton code PIN (`ADMIN_PIN` dans `.env.local`) pour accéder aux captures Wave et aux commandes.
          </p>

          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]" />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                placeholder="Code PIN admin"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full rounded-xl border border-[#1C1917]/25 bg-[#F7F3EB] py-3 pl-10 pr-4 text-[15px] font-semibold tracking-widest text-[#1C1917] focus:border-[#D94826] focus:bg-[#FFFDF9] focus:outline-none"
              />
            </div>

            {authError && (
              <p className="rounded-xl border border-[#D94826]/40 bg-[#D94826]/10 px-3 py-2 text-[12px] font-medium text-[#9F2C14]">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn || !pin.trim()}
              className="w-full rounded-full border-2 border-[#1C1917] bg-[#D94826] px-5 py-3 text-[14px] font-bold text-[#FFFDF9] shadow-[0_3px_0_#1C1917] hover:bg-[#BE3B1D] disabled:opacity-60 cursor-pointer"
            >
              {loggingIn ? "Connexion…" : "Entrer"}
            </button>
          </form>

          <div className="mt-4 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#57534E] hover:text-[#1C1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Retour à la boutique
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="paper-surface min-h-screen w-full pb-12">
      {/* En-tête sticky */}
      <header className="sticky top-0 z-20 border-b border-[#1C1917]/12 bg-[#F7F3EB]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="flex items-center">
              <Image
                src="/brand/revolux-logo-principal.svg"
                alt="Revolux"
                width={126}
                height={27}
                className="h-[25px] w-auto"
              />
            </Link>
            <span className="rounded-full border border-[#1C1917] bg-[#EAB308] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1C1917]">
              Admin
            </span>
            <span className="rounded-full border border-[#1C1917]/15 bg-[#FFFDF9] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#57534E]">
              {mode === "supabase" ? "Supabase" : "Démo"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-full border border-[#1C1917]/20 bg-[#FFFDF9] px-3 py-1.5 text-[12px] font-semibold text-[#1C1917] hover:bg-[#EDE4D2]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Boutique
            </Link>
            <button
              type="button"
              onClick={loadOrders}
              disabled={loadingData}
              className="inline-flex items-center gap-1 rounded-full border border-[#1C1917]/20 bg-[#FFFDF9] px-3 py-1.5 text-[12px] font-semibold text-[#1C1917] hover:bg-[#EDE4D2] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`} />
              Actualiser
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Déconnexion admin"
              className="inline-flex items-center gap-1 rounded-full border border-[#1C1917]/20 bg-[#1C1917] px-3 py-1.5 text-[12px] font-semibold text-[#FFFDF9] hover:bg-[#322C28] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] space-y-5 px-4 pt-5">
        {dataError && (
          <div className="rounded-xl border border-[#D94826]/40 bg-[#D94826]/10 px-4 py-3 text-[13px] font-medium text-[#9F2C14]">
            {dataError}
          </div>
        )}

        {/* 4 Cartes KPI */}
        {kpis && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card-paper rounded-2xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                En attente
              </p>
              <p className="tabular-nums font-display mt-1 text-[28px] leading-none text-[#D94826]">
                {kpis.en_attente}
              </p>
              <p className="mt-1 text-[11px] text-[#57534E]">à vérifier sur Wave</p>
            </div>
            <div className="card-paper rounded-2xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                Validées
              </p>
              <p className="tabular-nums font-display mt-1 text-[28px] leading-none text-[#15803D]">
                {kpis.validees}
              </p>
              <p className="mt-1 text-[11px] text-[#57534E]">
                +{kpis.livrees} livrée{kpis.livrees > 1 ? "s" : ""}
              </p>
            </div>
            <div className="card-paper rounded-2xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                À payer restos
              </p>
              <p className="tabular-nums font-display mt-1 text-[22px] leading-tight text-[#1C1917]">
                {formatFcfa(kpis.a_payer_restos_fcfa)}
              </p>
              <p className="mt-1 text-[11px] text-[#57534E]">part restaurants</p>
            </div>
            <div className="card-paper rounded-2xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                Marge nette
              </p>
              <p className="tabular-nums font-display mt-1 text-[22px] leading-tight text-[#D94826]">
                {formatFcfa(kpis.marge_nette_fcfa)}
              </p>
              <p className="tabular-nums mt-1 text-[11px] text-[#57534E]">
                com. {formatFcfa(kpis.commissions_fcfa)} + livr. {formatFcfa(kpis.livraisons_fcfa)}
              </p>
            </div>
          </section>
        )}

        {/* Onglets */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("commandes")}
            className={`rounded-full border px-4 py-2 text-[13px] font-bold cursor-pointer ${
              tab === "commandes"
                ? "border-[#1C1917] bg-[#1C1917] text-[#FFFDF9]"
                : "border-[#1C1917]/20 bg-[#FFFDF9] text-[#1C1917]"
            }`}
          >
            Paiements &amp; Commandes ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("cuisine")}
            className={`rounded-full border px-4 py-2 text-[13px] font-bold cursor-pointer ${
              tab === "cuisine"
                ? "border-[#1C1917] bg-[#1C1917] text-[#FFFDF9]"
                : "border-[#1C1917]/20 bg-[#FFFDF9] text-[#1C1917]"
            }`}
          >
            Cuisine &amp; Restos ({cuisine.reduce((s, c) => s + c.total_articles, 0)} plats)
          </button>
        </div>

        {tab === "commandes" ? (
          <section className="space-y-4">
            {/* Filtres par statut */}
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: "all", label: "Toutes" },
                  { id: "en_attente", label: "En attente" },
                  { id: "validee", label: "Validées" },
                  { id: "livree", label: "Livrées" },
                  { id: "refusee", label: "Refusées" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[12px] font-semibold cursor-pointer ${
                    statusFilter === f.id
                      ? "border-[#D94826] bg-[#D94826] text-[#FFFDF9]"
                      : "border-[#1C1917]/15 bg-[#FFFDF9] text-[#1C1917]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredOrders.length === 0 ? (
              <div className="card-paper rounded-2xl p-8 text-center text-[14px] text-[#57534E]">
                Aucune commande dans cette catégorie pour le moment.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredOrders.map((order) => {
                  const badge = STATUS_BADGE[order.statut] || STATUS_BADGE.en_attente;
                  const busy = updatingId === order.id;

                  return (
                    <article key={order.id} className="card-paper flex flex-col gap-3 rounded-2xl p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="tabular-nums text-[14px] font-bold text-[#1C1917]">
                            {order.reference}
                          </p>
                          <p className="text-[12px] text-[#57534E]">
                            {new Date(order.created_at).toLocaleString("fr-FR", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {/* Client + Capture */}
                      <div className="flex gap-3">
                        {order.signed_capture_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxUrl({
                                url: order.signed_capture_url!,
                                ref: order.reference,
                              })
                            }
                            aria-label={`Agrandir la capture Wave de ${order.reference}`}
                            className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl border border-[#1C1917]/20 bg-[#EDE4D2] cursor-pointer"
                          >
                            <Image
                              src={order.signed_capture_url}
                              alt={`Capture Wave ${order.reference}`}
                              fill
                              sizes="80px"
                              className="object-cover"
                            />
                            <span className="absolute inset-x-0 bottom-0 bg-[#1C1917]/75 py-0.5 text-[9px] font-bold text-[#FFFDF9]">
                              Agrandir
                            </span>
                          </button>
                        ) : (
                          <div className="flex h-24 w-20 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-[#1C1917]/25 bg-[#F7F3EB] p-1.5 text-center text-[10px] text-[#57534E]">
                            <Clock className="mb-1 h-4 w-4 opacity-60" />
                            Capture locale
                          </div>
                        )}

                        <div className="min-w-0 flex-1 text-[12px] leading-relaxed">
                          <p className="truncate font-bold text-[#1C1917]">
                            {order.nom_prenom || "Client"}
                          </p>
                          <p className="tabular-nums text-[#57534E]">{order.telephone}</p>
                          <p className="text-[#57534E]">
                            {order.site} · <strong className="text-[#1C1917]">{order.chambre}</strong>
                          </p>
                          <p className="mt-1">
                            Wave ID :{" "}
                            <span className="tabular-nums rounded bg-[#EAB308]/35 px-1.5 py-0.5 font-bold text-[#1C1917]">
                              {order.wave_tx_id}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Liste articles */}
                      <ul className="space-y-1 border-t border-dashed border-[#1C1917]/15 pt-2.5 text-[12px]">
                        {order.items.map((line) => (
                          <li key={`${order.id}-${line.id}`} className="flex justify-between gap-2">
                            <span className="text-[#1C1917]">
                              <strong>{line.quantite}×</strong> {line.plat}
                              {line.variante !== "Standard" ? ` (${line.variante})` : ""}{" "}
                              <span className="text-[#57534E]">· {line.restaurant}</span>
                            </span>
                            <span className="tabular-nums shrink-0 font-semibold text-[#1C1917]">
                              {formatFcfa(line.total_ligne_fcfa)}
                            </span>
                          </li>
                        ))}
                        {order.note && (
                          <li className="rounded-lg bg-[#F7F3EB] px-2.5 py-1 text-[11px] italic text-[#57534E]">
                            Note : «&nbsp;{order.note}&nbsp;»
                          </li>
                        )}
                      </ul>

                      <div className="flex items-center justify-between border-t border-[#1C1917]/12 pt-2 text-[13px]">
                        <span className="text-[#57534E]">
                          Livraison :{" "}
                          {order.livraison_offerte_vip
                            ? "0 F (VIP)"
                            : formatFcfa(order.frais_livraison_fcfa)}
                        </span>
                        <span className="tabular-nums font-display text-[19px] text-[#D94826]">
                          {formatFcfa(order.total_fcfa)}
                        </span>
                      </div>

                      {/* Motif du refus affiché clairement */}
                      {order.statut === "refusee" && (
                        <div className="rounded-xl border border-[#D94826]/40 bg-[#D94826]/10 px-3 py-2 text-[12px] text-[#9F2C14]">
                          <strong>Motif du refus :</strong>{" "}
                          {order.motif_refus || "Non précisé"}
                        </div>
                      )}

                      {/* Formulaire inline de refus avec motifs rapides */}
                      {refusingId === order.id && (
                        <div className="space-y-2 rounded-xl border border-[#D94826]/40 bg-[#F7F3EB] p-3">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-[#9F2C14]">
                            Choisis ou écris le motif du refus (visible par le client)
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_REFUS_MOTIFS.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setRefusMotif(m)}
                                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                  refusMotif === m
                                    ? "border-[#D94826] bg-[#D94826] text-[#FFFDF9]"
                                    : "border-[#1C1917]/20 bg-[#FFFDF9] text-[#1C1917]"
                                }`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            maxLength={240}
                            placeholder="Ou précise le motif ici..."
                            value={refusMotif}
                            onChange={(e) => setRefusMotif(e.target.value)}
                            className="w-full rounded-lg border border-[#1C1917]/25 bg-[#FFFDF9] px-3 py-1.5 text-[12px] text-[#1C1917] focus:border-[#D94826] focus:outline-none"
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={busy || refusMotif.trim().length < 2}
                              onClick={() => handleUpdateStatus(order.id, "refusee", refusMotif)}
                              className="flex-1 rounded-full border-2 border-[#1C1917] bg-[#D94826] px-3 py-1.5 text-[12px] font-bold text-[#FFFDF9] disabled:opacity-50 cursor-pointer"
                            >
                              Confirmer le refus
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRefusingId(null);
                                setRefusMotif("");
                              }}
                              className="rounded-full border border-[#1C1917]/20 bg-[#FFFDF9] px-3 py-1.5 text-[12px] font-semibold text-[#1C1917] cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Actions 1 clic — machine à états stricte */}
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                        {order.statut === "en_attente" && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateStatus(order.id, "validee")}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border-2 border-[#1C1917] bg-[#15803D] px-3 py-2 text-[12px] font-bold text-[#FFFDF9] hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Valider (+1 tampon)
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRefusingId(order.id);
                                setRefusMotif("");
                                setConfirmDeleteId(null);
                              }}
                              className="inline-flex items-center justify-center gap-1 rounded-full border border-[#D94826]/40 bg-[#D94826]/10 px-3 py-2 text-[12px] font-bold text-[#9F2C14] hover:bg-[#D94826]/20 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Refuser
                            </button>
                          </>
                        )}

                        {order.statut === "validee" && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateStatus(order.id, "livree")}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border-2 border-[#1C1917] bg-[#1C1917] px-3 py-2 text-[12px] font-bold text-[#FFFDF9] hover:bg-[#322C28] disabled:opacity-50 cursor-pointer"
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                              Marquer livrée
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRefusingId(order.id);
                                setRefusMotif("");
                                setConfirmDeleteId(null);
                              }}
                              className="inline-flex items-center justify-center gap-1 rounded-full border border-[#D94826]/40 bg-[#D94826]/10 px-3 py-2 text-[12px] font-bold text-[#9F2C14] hover:bg-[#D94826]/20 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Refuser
                            </button>
                          </>
                        )}

                        {order.statut === "refusee" && (
                          <>
                            <a
                              href={buildStudentWaLink(order)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border-2 border-[#1C1917] bg-[#EAB308] px-3 py-2 text-[12px] font-bold text-[#1C1917] hover:bg-[#D9A307]"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              Prévenir sur WhatsApp
                            </a>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleUpdateStatus(order.id, "en_attente")}
                              className="inline-flex items-center justify-center gap-1 rounded-full border border-[#1C1917]/25 bg-[#FFFDF9] px-3 py-2 text-[12px] font-semibold text-[#1C1917] hover:bg-[#EDE4D2] disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              En attente
                            </button>
                          </>
                        )}

                        {order.statut !== "refusee" && (
                          <a
                            href={buildStudentWaLink(order)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Contacter ${order.nom_prenom || "le client"} sur WhatsApp`}
                            className="inline-flex items-center justify-center gap-1 rounded-full border border-[#1C1917]/20 bg-[#FFFDF9] px-3 py-2 text-[12px] font-semibold text-[#1C1917] hover:bg-[#EDE4D2]"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-[#15803D]" />
                            WhatsApp
                          </a>
                        )}

                        {/* Suppression en 2 clics */}
                        {confirmDeleteId === order.id ? (
                          <div className="flex w-full items-center justify-end gap-1.5 pt-1">
                            <span className="mr-auto text-[11px] font-semibold text-[#9F2C14]">
                              Supprimer définitivement (base + capture)&nbsp;?
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteOrder(order.id)}
                              className="rounded-full border border-[#1C1917] bg-[#D94826] px-3 py-1 text-[11px] font-bold text-[#FFFDF9] disabled:opacity-50 cursor-pointer"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-full border border-[#1C1917]/20 bg-[#FFFDF9] px-3 py-1 text-[11px] font-semibold text-[#1C1917] cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setConfirmDeleteId(order.id);
                              setRefusingId(null);
                            }}
                            aria-label={`Supprimer la commande ${order.reference}`}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#1C1917]/15 bg-[#F7F3EB] text-[#57534E] hover:border-[#D94826]/40 hover:bg-[#D94826]/10 hover:text-[#9F2C14] disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          /* Onglet Cuisine & Restos */
          <section className="space-y-4">
            {cuisine.length === 0 ? (
              <div className="card-paper rounded-2xl p-8 text-center text-[14px] text-[#57534E]">
                Aucune commande validée prête à envoyer en cuisine. Valide d&apos;abord les paiements Wave dans l&apos;onglet précédent.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {cuisine.map((recap) => (
                  <article key={recap.restaurant} className="card-paper rounded-2xl p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-display text-[22px] text-[#1C1917]">
                          {recap.restaurant}
                        </h2>
                        <p className="text-[12px] text-[#57534E]">{recap.telephone}</p>
                      </div>
                      <span className="tabular-nums rounded-full border border-[#1C1917] bg-[#EAB308] px-2.5 py-0.5 text-[11px] font-bold text-[#1C1917]">
                        {recap.total_articles} article{recap.total_articles > 1 ? "s" : ""}
                      </span>
                    </div>

                    <ul className="mt-4 space-y-2 border-y border-dashed border-[#1C1917]/15 py-3 text-[13px]">
                      {recap.plats.map((p) => (
                        <li key={p.id} className="flex justify-between gap-2">
                          <span className="text-[#1C1917]">
                            <strong>{p.quantite}×</strong> {p.plat}
                            {p.variante !== "Standard" ? ` (${p.variante})` : ""}
                          </span>
                          <span className="tabular-nums shrink-0 font-semibold text-[#1C1917]">
                            {formatFcfa(p.total_resto_fcfa)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 space-y-1 text-[13px]">
                      <div className="flex justify-between">
                        <span className="text-[#57534E]">À reverser au resto</span>
                        <span className="tabular-nums font-bold text-[#1C1917]">
                          {formatFcfa(recap.a_payer_resto_fcfa)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#57534E]">Commission Revolux</span>
                        <span className="tabular-nums font-bold text-[#D94826]">
                          {formatFcfa(recap.commission_fcfa)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCuisine(recap)}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#1C1917] bg-[#1C1917] px-4 py-2.5 text-[13px] font-bold text-[#FFFDF9] hover:bg-[#322C28] cursor-pointer"
                    >
                      {copiedResto === recap.restaurant ? (
                        <>
                          <CheckCheck className="h-4 w-4 text-[#EAB308]" />
                          Commande copiée !
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copier la commande WhatsApp
                        </>
                      )}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Lightbox plein écran capture Wave */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/85 p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Fermer la capture"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-[#FFFDF9]/30 bg-[#1C1917] text-[#FFFDF9] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="relative max-h-[88vh] w-full max-w-[460px] overflow-hidden rounded-2xl border border-[#FFFDF9]/20 bg-[#1C1917]">
            <p className="bg-[#1C1917] px-4 py-2 text-center text-[12px] font-bold text-[#EAB308]">
              Capture Wave · {lightboxUrl.ref}
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl.url}
              alt={`Capture Wave ${lightboxUrl.ref}`}
              className="max-h-[80vh] w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}

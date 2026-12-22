"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Check, Clock, MessageCircle, PackageCheck, Save, XCircle } from "lucide-react";
import { INP_SITES, type OrderRecord, type OrderStatus, type UserProfile } from "@/lib/types";
import { formatFcfa } from "./DishCard";

const SUPPORT_WA = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "0170143777").replace(/\D+/g, "");

gsap.registerPlugin(useGSAP);

interface ProfileViewProps {
  profile: UserProfile | null;
  onSaveProfile: (updated: UserProfile) => void;
  refreshToken: number;
}

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  en_attente: {
    label: "En attente",
    badgeClass: "bg-[#EAB308]/25 text-[#1C1917] border-[#EAB308]",
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  validee: {
    label: "Validée",
    badgeClass: "bg-[#15803D]/15 text-[#14532D] border-[#15803D]/40",
    icon: <Check className="h-3.5 w-3.5" />,
  },
  livree: {
    label: "Livrée",
    badgeClass: "bg-[#1C1917] text-[#FFFDF9] border-[#1C1917]",
    icon: <PackageCheck className="h-3.5 w-3.5" />,
  },
  refusee: {
    label: "Refusée",
    badgeClass: "bg-[#D94826]/15 text-[#9F2C14] border-[#D94826]/40",
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
};

export function ProfileView({ profile, onSaveProfile, refreshToken }: ProfileViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [nomPrenom, setNomPrenom] = useState(profile?.nom_prenom || "");
  const [site, setSite] = useState(profile?.site || "INP Sud");
  const [telephone, setTelephone] = useState(profile?.telephone || "");
  const [chambre, setChambre] = useState(profile?.chambre || "");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [tamponCount, setTamponCount] = useState(
    Math.min(3, (profile?.nb_commandes_validees ?? 0) % 4)
  );
  const [loadingOrders, setLoadingOrders] = useState(false);

  useEffect(() => {
    setNomPrenom(profile?.nom_prenom || "");
    setSite(profile?.site || "INP Sud");
    setTelephone(profile?.telephone || "");
    setChambre(profile?.chambre || "");
  }, [profile]);

  useEffect(() => {
    if (!profile?.telephone) return;
    let active = true;
    setLoadingOrders(true);
    fetch(`/api/orders/mine?telephone=${encodeURIComponent(profile.telephone)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.orders)) setOrders(data.orders);
        if (typeof data.tampon_count === "number") setTamponCount(data.tampon_count);
      })
      .catch(() => {
        // Silencieux en local si offline
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
  }, [profile?.telephone, refreshToken]);

  useGSAP(
    () => {
      if (!rootRef.current) return;
      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) return;
      gsap.from(".stamp-slot-active", {
        scale: 0.7,
        rotate: -18,
        opacity: 0,
        duration: 0.35,
        stagger: 0.08,
        ease: "back.out(2)",
      });
    },
    { scope: rootRef, dependencies: [tamponCount] }
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nom_prenom: nomPrenom.trim(),
          site,
          telephone: telephone.replace(/\D+/g, ""),
          chambre: chambre.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveError(data.error || "Impossible d'enregistrer.");
        return;
      }
      onSaveProfile(data.profile as UserProfile);
      setSaveMessage("Profil mis à jour.");
    } catch {
      setSaveError("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div ref={rootRef} className="space-y-5 pb-8 pt-2">
      {/* Carte Tampon */}
      <section className="card-paper rounded-2xl p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-hand text-[19px] font-bold leading-none text-[#D94826]">
              carte fidélité
            </p>
            <h2 className="font-display mt-1 text-[22px] text-[#1C1917]">
              Carte Tampon
            </h2>
          </div>
          {profile?.is_vip && (
            <span className="shrink-0 rounded-full border border-[#1C1917] bg-[#EAB308] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#1C1917]">
              Fondateur
            </span>
          )}
        </div>

        <p className="mt-1 text-[12px] text-[#57534E]">
          {profile?.first_delivery_free
            ? "Ta 1re livraison en chambre est déjà offerte (statut fondateur)."
            : "3 commandes validées = ta prochaine livraison en chambre offerte."}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {[1, 2, 3].map((slot) => {
            const active = slot <= tamponCount;
            return (
              <div
                key={slot}
                className={`flex aspect-square flex-col items-center justify-center rounded-full border-2 border-dashed ${
                  active
                    ? "stamp-slot-active border-[#D94826] bg-[#D94826]/10 text-[#D94826]"
                    : "border-[#1C1917]/25 bg-[#F7F3EB] text-[#1C1917]/35"
                }`}
              >
                <span className="font-display text-[22px] leading-none">
                  {active ? "R" : slot}
                </span>
                <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide">
                  {active ? "Validé" : "Tampon"}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between text-[12px] font-semibold">
          <span className="text-[#57534E]">Progression</span>
          <span className="tabular-nums text-[#1C1917]">{tamponCount} / 3</span>
        </div>
      </section>

      {/* Mes coordonnées */}
      <section className="card-paper rounded-2xl p-4">
        <h2 className="font-display text-[20px] text-[#1C1917]">Mes infos</h2>
        <form onSubmit={handleSave} className="mt-3 space-y-3">
          <div>
            <label htmlFor="prof-nom" className="block text-[12px] font-semibold text-[#1C1917]">
              Nom &amp; prénom
            </label>
            <input
              id="prof-nom"
              type="text"
              value={nomPrenom}
              onChange={(e) => setNomPrenom(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#1C1917]/20 bg-[#F7F3EB] px-3 py-2 text-[14px] text-[#1C1917] focus:border-[#D94826] focus:bg-[#FFFDF9] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="prof-site" className="block text-[12px] font-semibold text-[#1C1917]">
                Site
              </label>
              <select
                id="prof-site"
                value={site}
                onChange={(e) => setSite(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#1C1917]/20 bg-[#F7F3EB] px-2.5 py-2 text-[13px] text-[#1C1917] focus:border-[#D94826] focus:bg-[#FFFDF9] focus:outline-none"
              >
                {INP_SITES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prof-chambre" className="block text-[12px] font-semibold text-[#1C1917]">
                Chambre
              </label>
              <input
                id="prof-chambre"
                type="text"
                value={chambre}
                onChange={(e) => setChambre(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#1C1917]/20 bg-[#F7F3EB] px-3 py-2 text-[13px] text-[#1C1917] focus:border-[#D94826] focus:bg-[#FFFDF9] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-tel" className="block text-[12px] font-semibold text-[#1C1917]">
              WhatsApp
            </label>
            <input
              id="prof-tel"
              type="tel"
              inputMode="numeric"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              className="tabular-nums mt-1 w-full rounded-xl border border-[#1C1917]/20 bg-[#F7F3EB] px-3 py-2 text-[14px] text-[#1C1917] focus:border-[#D94826] focus:bg-[#FFFDF9] focus:outline-none"
            />
          </div>

          {saveError && (
            <p className="text-[12px] font-medium text-[#9F2C14]">{saveError}</p>
          )}
          {saveMessage && (
            <p className="text-[12px] font-semibold text-[#15803D]">{saveMessage}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#1C1917] bg-[#1C1917] px-4 py-2.5 text-[13px] font-bold text-[#FFFDF9] hover:bg-[#322C28] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Enregistrement..." : "Enregistrer mes infos"}</span>
          </button>
        </form>
      </section>

      {/* Suivi de mes commandes */}
      <section className="space-y-2.5">
        <h2 className="font-display text-[20px] text-[#1C1917]">Mes commandes</h2>
        {loadingOrders ? (
          <div className="card-paper rounded-2xl p-4 text-[13px] text-[#57534E]">
            Chargement de ton historique...
          </div>
        ) : orders.length === 0 ? (
          <div className="card-paper rounded-2xl p-5 text-center">
            <p className="text-[13px] font-medium text-[#1C1917]">
              Aucune commande enregistrée pour l&apos;instant.
            </p>
            <p className="mt-1 text-[12px] text-[#57534E]">
              Dès ta première commande validée via Wave, elle apparaîtra ici avec son statut.
            </p>
          </div>
        ) : (
          orders.map((order) => {
            const meta = STATUS_META[order.statut] || STATUS_META.en_attente;
            return (
              <article key={order.id} className="card-paper rounded-2xl p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="tabular-nums text-[12px] font-bold text-[#1C1917]">
                      {order.reference}
                    </p>
                    <p className="text-[11px] text-[#57534E]">
                      Wave ID : <span className="tabular-nums font-semibold">{order.wave_tx_id}</span>
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                  >
                    {meta.icon}
                    {meta.label}
                  </span>
                </div>

                <ul className="mt-2.5 space-y-1 border-t border-dashed border-[#1C1917]/15 pt-2 text-[12px] text-[#1C1917]">
                  {order.items.map((line) => (
                    <li key={`${order.id}-${line.id}`} className="flex justify-between gap-2">
                      <span className="truncate">
                        {line.quantite}× {line.plat}
                        {line.variante !== "Standard" ? ` (${line.variante})` : ""}
                      </span>
                      <span className="tabular-nums shrink-0 font-medium">
                        {formatFcfa(line.total_ligne_fcfa)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-2.5 flex items-center justify-between border-t border-[#1C1917]/10 pt-2 text-[13px]">
                  <span className="text-[#57534E]">
                    {order.site} · {order.chambre}
                  </span>
                  <span className="tabular-nums font-bold text-[#D94826]">
                    {formatFcfa(order.total_fcfa)}
                  </span>
                </div>

                {order.statut === "refusee" && (
                  <div className="mt-2.5 space-y-2 rounded-xl border border-[#D94826]/40 bg-[#D94826]/10 p-3 text-[12px] text-[#9F2C14]">
                    <p>
                      <strong>Motif du refus :</strong>{" "}
                      {order.motif_refus || "Paiement Wave non vérifié"}
                    </p>
                    <a
                      href={`https://wa.me/225${SUPPORT_WA}?text=${encodeURIComponent(
                        `Salut Revolux ! Ma commande ${order.reference} (Wave ID : ${order.wave_tx_id}) a été refusée (${order.motif_refus || "vérification paiement"}). Pouvez-vous m'aider ?`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#1C1917] bg-[#FFFDF9] px-3 py-1.5 text-[11px] font-bold text-[#1C1917]"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#15803D]" />
                      Contacter le support WhatsApp
                    </a>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}

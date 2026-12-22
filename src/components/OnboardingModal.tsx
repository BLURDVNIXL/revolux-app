"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { INP_SITES, type UserProfile } from "@/lib/types";

gsap.registerPlugin(useGSAP);

interface OnboardingModalProps {
  initialProfile: UserProfile | null;
  onComplete: (profile: UserProfile) => void;
}

export function OnboardingModal({ initialProfile, onComplete }: OnboardingModalProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [nomPrenom, setNomPrenom] = useState(initialProfile?.nom_prenom || "");
  const [site, setSite] = useState(initialProfile?.site || "INP Sud");
  const [telephone, setTelephone] = useState(initialProfile?.telephone || "");
  const [chambre, setChambre] = useState(initialProfile?.chambre || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vipBanner, setVipBanner] = useState<string | null>(null);

  useGSAP(
    () => {
      if (!wrapRef.current) return;
      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) return;
      gsap.from(".onb-card", {
        y: 26,
        opacity: 0,
        scale: 0.97,
        duration: 0.42,
        ease: "power3.out",
      });
    },
    { scope: wrapRef }
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setVipBanner(null);

    const cleanedPhone = telephone.replace(/\D+/g, "");
    if (nomPrenom.trim().length < 2) {
      setError("Indique ton nom et prénom.");
      return;
    }
    if (!/^0\d{9}$/.test(cleanedPhone)) {
      setError("Entre un numéro WhatsApp à 10 chiffres (ex. 0700669231).");
      return;
    }
    if (chambre.trim().length < 1) {
      setError("Indique ton bâtiment / numéro de chambre.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nom_prenom: nomPrenom.trim(),
          site,
          telephone: cleanedPhone,
          chambre: chambre.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Impossible d'enregistrer ton profil.");
        return;
      }

      const saved = data.profile as UserProfile;
      if (saved.is_vip && saved.first_delivery_free) {
        setVipBanner("Numéro fondateur reconnu : ta 1re livraison en chambre est offerte !");
        window.setTimeout(() => onComplete(saved), 950);
      } else {
        onComplete(saved);
      }
    } catch {
      setError("Connexion impossible. Réessaie dans un instant.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      ref={wrapRef}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#1C1917]/55 p-4 backdrop-blur-[2px]"
    >
      <div className="onb-card paper-surface relative w-full max-w-[420px] rounded-2xl border border-[#1C1917]/20 p-5 shadow-2xl">
        <Image
          src="/brand/scotch-papier.svg"
          alt=""
          width={92}
          height={28}
          aria-hidden="true"
          className="pointer-events-none absolute -top-3.5 left-1/2 h-[26px] w-[88px] -translate-x-1/2"
        />

        <div className="flex items-center pt-1">
          <Image
            src="/brand/revolux-logo-principal.svg"
            alt="Revolux"
            width={132}
            height={28}
            className="h-[26px] w-auto"
          />
        </div>

        <h1 className="font-display mt-4 text-[24px] leading-tight text-[#1C1917]">
          Où te livrer ce week-end&nbsp;?
        </h1>
        <p className="mt-1 text-[13px] leading-relaxed text-[#57534E]">
          Remplis une seule fois ces 4 infos pour pré-remplir tes commandes et activer ta carte tampon.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="onb-nom" className="block text-[12px] font-semibold text-[#1C1917]">
              Nom &amp; prénom
            </label>
            <input
              id="onb-nom"
              type="text"
              autoComplete="name"
              placeholder="Ex. Kouassi Jean-Marc"
              value={nomPrenom}
              onChange={(e) => setNomPrenom(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#1C1917]/25 bg-[#FFFDF9] px-3.5 py-2.5 text-[14px] text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D94826] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="onb-site" className="block text-[12px] font-semibold text-[#1C1917]">
                Site INP-HB
              </label>
              <select
                id="onb-site"
                value={site}
                onChange={(e) => setSite(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#1C1917]/25 bg-[#FFFDF9] px-3 py-2.5 text-[14px] text-[#1C1917] focus:border-[#D94826] focus:outline-none"
              >
                {INP_SITES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="onb-chambre" className="block text-[12px] font-semibold text-[#1C1917]">
                Chambre
              </label>
              <input
                id="onb-chambre"
                type="text"
                placeholder="Ex. Bât. C - 204"
                value={chambre}
                onChange={(e) => setChambre(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#1C1917]/25 bg-[#FFFDF9] px-3 py-2.5 text-[14px] text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D94826] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="onb-tel" className="block text-[12px] font-semibold text-[#1C1917]">
              Numéro WhatsApp (10 chiffres)
            </label>
            <input
              id="onb-tel"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="Ex. 0700669231"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              className="tabular-nums mt-1 w-full rounded-xl border border-[#1C1917]/25 bg-[#FFFDF9] px-3.5 py-2.5 text-[14px] text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D94826] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#57534E]">
              Utilisé pour te contacter à l&apos;arrivée et détecter automatiquement les 47 fondateurs.
            </p>
          </div>

          {site !== "INP Sud" && (
            <div className="rounded-xl border border-[#EAB308]/60 bg-[#EAB308]/15 px-3 py-2 text-[12px] text-[#1C1917]">
              On démarre sur <strong>INP Sud</strong> — tu pourras parcourir tout le menu et être prévenu dès qu&apos;on ouvre sur <strong>{site}</strong>.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#D94826]/40 bg-[#D94826]/10 px-3 py-2 text-[12px] font-medium text-[#9F2C14]">
              {error}
            </div>
          )}

          {vipBanner && (
            <div className="rounded-xl border border-[#1C1917]/20 bg-[#EAB308] px-3 py-2 text-[12px] font-bold text-[#1C1917]">
              {vipBanner}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-full border-2 border-[#1C1917] bg-[#D94826] px-5 py-3 text-[15px] font-bold text-[#FFFDF9] shadow-[0_3px_0_#1C1917] transition-all hover:bg-[#BE3B1D] active:translate-y-[1px] active:shadow-[0_1px_0_#1C1917] disabled:opacity-60 cursor-pointer"
          >
            {loading ? "Vérification..." : "Découvrir le menu →"}
          </button>
        </form>
      </div>
    </div>
  );
}

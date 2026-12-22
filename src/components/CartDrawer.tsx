"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Minus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  DELIVERY_FEE_FCFA,
  type MenuItem,
  type OrderRecord,
  type UserProfile,
} from "@/lib/types";
import { formatFcfa } from "./DishCard";

gsap.registerPlugin(useGSAP);

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: Record<string, number>;
  menuItems: MenuItem[];
  profile: UserProfile | null;
  waveUrl: string;
  onAdd: (item: MenuItem) => void;
  onDecrement: (id: string) => void;
  onRemove: (id: string) => void;
  onOrderSuccess: (order: OrderRecord, updatedProfile: UserProfile) => void;
  onNeedProfile: () => void;
  onOpenProfile: () => void;
}

export function CartDrawer({
  open,
  onClose,
  cart,
  menuItems,
  profile,
  waveUrl,
  onAdd,
  onDecrement,
  onRemove,
  onOrderSuccess,
  onNeedProfile,
  onOpenProfile,
}: CartDrawerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [waveTxId, setWaveTxId] = useState("");
  const [note, setNote] = useState("");
  const [captureFile, setCaptureFile] = useState<File | null>(null);
  const [capturePreview, setCapturePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);

  useGSAP(
    () => {
      if (!open || !rootRef.current) return;
      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) return;
      gsap.from(".cart-sheet", {
        y: 44,
        opacity: 0,
        duration: 0.34,
        ease: "power3.out",
      });
    },
    { scope: rootRef, dependencies: [open] }
  );

  const byId = useMemo(() => new Map(menuItems.map((m) => [m.id, m])), [menuItems]);

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const item = byId.get(id);
        if (!item) return null;
        return { item, qty, lineTotal: item.prix_client_fcfa * qty };
      })
      .filter((x): x is { item: MenuItem; qty: number; lineTotal: number } => Boolean(x));
  }, [cart, byId]);

  const restaurantIdsInCart = useMemo(
    () => new Set(cartLines.map((l) => l.item.restaurant_id)),
    [cartLines]
  );

  const suggestions = useMemo(() => {
    const inCartIds = new Set(cartLines.map((l) => l.item.id));
    const pool = menuItems.filter(
      (m) =>
        m.is_upsell &&
        !inCartIds.has(m.id) &&
        m.prix_client_fcfa <= 2000 &&
        (restaurantIdsInCart.size === 0 || restaurantIdsInCart.has(m.restaurant_id))
    );
    // Diversifie les extras (boisson, jus, dessert/glace, supplément) sans répéter le même nom
    const picked: MenuItem[] = [];
    const seenCats = new Set<string>();
    const seenNames = new Set<string>();
    for (const item of pool) {
      if (picked.length >= 8) break;
      if (!seenCats.has(item.categorie) && !seenNames.has(item.plat)) {
        picked.push(item);
        seenCats.add(item.categorie);
        seenNames.add(item.plat);
      }
    }
    for (const item of pool) {
      if (picked.length >= 8) break;
      if (!seenNames.has(item.plat)) {
        picked.push(item);
        seenNames.add(item.plat);
      }
    }
    return picked;
  }, [menuItems, cartLines, restaurantIdsInCart]);

  const sousTotal = cartLines.reduce((acc, l) => acc + l.lineTotal, 0);
  const firstDeliveryFree = Boolean(profile?.first_delivery_free);
  const deliveryFee = cartLines.length === 0 ? 0 : firstDeliveryFree ? 0 : DELIVERY_FEE_FCFA;
  const totalFcfa = sousTotal + deliveryFee;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null;
    setError(null);
    if (!file) {
      setCaptureFile(null);
      setCapturePreview(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("La capture dépasse 5 Mo.");
      return;
    }
    setCaptureFile(file);
    const reader = new FileReader();
    reader.onload = () => setCapturePreview(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!profile) {
      onNeedProfile();
      return;
    }
    if (cartLines.length === 0) {
      setError("Ajoute au moins un plat à ton panier.");
      return;
    }
    if (!captureFile) {
      setError("Ajoute la capture d'écran de ton paiement Wave.");
      return;
    }
    const cleanTx = waveTxId.trim().toUpperCase();
    if (cleanTx.length < 4) {
      setError("Saisis l'ID de transaction Wave figurant sur ton reçu.");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("telephone", profile.telephone);
      formData.append("nom_prenom", profile.nom_prenom);
      formData.append("site", profile.site);
      formData.append("chambre", profile.chambre);
      formData.append("wave_tx_id", cleanTx);
      formData.append("note", note.trim());
      formData.append(
        "items",
        JSON.stringify(cartLines.map((l) => ({ id: l.item.id, quantite: l.qty })))
      );
      formData.append("capture", captureFile);

      const res = await fetch("/api/orders", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Impossible d'enregistrer la commande.");
        return;
      }

      setConfirmedOrder(data.order as OrderRecord);
      setWaveTxId("");
      setNote("");
      setCaptureFile(null);
      setCapturePreview(null);
      onOrderSuccess(data.order as OrderRecord, data.profile as UserProfile);
    } catch {
      setError("Erreur réseau. Réessaie dans quelques secondes.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleClose() {
    setConfirmedOrder(null);
    setError(null);
    onClose();
  }

  if (!open) return null;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Mon panier Revolux"
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#1C1917]/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="cart-sheet paper-surface flex max-h-[92vh] w-full max-w-[460px] flex-col rounded-t-[28px] border border-[#1C1917]/20 shadow-2xl">
        {/* En-tête du tiroir */}
        <div className="flex items-center justify-between border-b border-[#1C1917]/12 px-5 pb-3 pt-4">
          <div>
            <h2 className="font-display text-[22px] text-[#1C1917]">
              {confirmedOrder ? "Commande envoyée !" : "Ton panier"}
            </h2>
            {!confirmedOrder && (
              <p className="text-[12px] text-[#57534E]">
                Livraison groupée en chambre · ce week-end
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer le panier"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#1C1917]/15 bg-[#FFFDF9] text-[#1C1917] hover:bg-[#EDE4D2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {confirmedOrder ? (
            <div className="card-paper rounded-2xl p-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#1C1917] bg-[#EAB308]">
                <CheckCircle2 className="h-7 w-7 text-[#1C1917]" />
              </div>
              <p className="font-hand mt-3 text-[22px] font-bold text-[#D94826]">
                bien reçu !
              </p>
              <h3 className="font-display mt-1 text-[20px] text-[#1C1917]">
                Réf. {confirmedOrder.reference}
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-[#57534E]">
                Ton paiement Wave (<span className="tabular-nums font-semibold text-[#1C1917]">{confirmedOrder.wave_tx_id}</span>) est en cours de vérification manuelle. Tu peux suivre le statut en direct dans ton onglet <strong>Profil</strong>.
              </p>
              <div className="mt-4 rounded-xl border border-[#1C1917]/12 bg-[#F7F3EB] px-3.5 py-2.5 text-left text-[12px]">
                <div className="flex justify-between">
                  <span className="text-[#57534E]">Total payé</span>
                  <span className="tabular-nums font-bold text-[#1C1917]">
                    {formatFcfa(confirmedOrder.total_fcfa)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-[#57534E]">Livraison</span>
                  <span className="font-semibold text-[#1C1917]">
                    {confirmedOrder.site} · {confirmedOrder.chambre}
                  </span>
                </div>
              </div>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 rounded-full border border-[#1C1917]/25 bg-[#FFFDF9] px-4 py-2.5 text-[13px] font-semibold text-[#1C1917] cursor-pointer"
                >
                  Retour au menu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onOpenProfile();
                  }}
                  className="flex-1 rounded-full border-2 border-[#1C1917] bg-[#D94826] px-4 py-2.5 text-[13px] font-bold text-[#FFFDF9] cursor-pointer"
                >
                  Suivre →
                </button>
              </div>
            </div>
          ) : cartLines.length === 0 ? (
            <div className="card-paper rounded-2xl p-6 text-center">
              <Image
                src="/brand/burger-braise.svg"
                alt=""
                width={64}
                height={64}
                className="mx-auto h-16 w-16 opacity-90"
              />
              <h3 className="font-display mt-3 text-[19px] text-[#1C1917]">
                Ton panier est encore vide
              </h3>
              <p className="mt-1 text-[13px] text-[#57534E]">
                Ajoute des chawarmas, pizzas, burgers ou boissons de Sucré Salé et L&apos;Épi d&apos;Or.
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="mt-4 rounded-full border-2 border-[#1C1917] bg-[#D94826] px-5 py-2.5 text-[13px] font-bold text-[#FFFDF9] cursor-pointer"
              >
                Voir le menu
              </button>
            </div>
          ) : (
            <form id="rvx-order-form" onSubmit={handleSubmit} className="space-y-4">
              {/* Articles dans le panier */}
              <div className="space-y-2.5">
                {cartLines.map(({ item, qty, lineTotal }) => (
                  <div
                    key={item.id}
                    className="card-paper flex items-center gap-3 rounded-xl p-2.5"
                  >
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[#1C1917]/10">
                      <Image
                        src={item.image_url}
                        alt={item.plat}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#1C1917]/55">
                        {item.restaurant}
                        {item.variante !== "Standard" ? ` · ${item.variante}` : ""}
                      </p>
                      <p className="truncate text-[13px] font-bold text-[#1C1917]">
                        {item.plat}
                      </p>
                      <p className="tabular-nums text-[12px] font-semibold text-[#D94826]">
                        {formatFcfa(lineTotal)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        aria-label={`Supprimer ${item.plat}`}
                        className="text-[#57534E] hover:text-[#D94826] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <div className="flex items-center gap-1 rounded-full border border-[#1C1917] bg-[#F7F3EB] p-0.5">
                        <button
                          type="button"
                          onClick={() => onDecrement(item.id)}
                          aria-label="Retirer 1"
                          className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FFFDF9] cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="tabular-nums min-w-[14px] text-center text-[11px] font-bold">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAdd(item)}
                          aria-label="Ajouter 1"
                          className="flex h-5 w-5 items-center justify-center rounded-full bg-[#D94826] text-[#FFFDF9] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Suggestions accompagnements / boissons / desserts */}
              {suggestions.length > 0 && (
                <section>
                  <div className="mb-2 flex items-baseline justify-between">
                    <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#1C1917]">
                      Complète avec un extra
                    </h3>
                    <span className="font-hand text-[16px] font-bold text-[#D94826]">
                      boisson &amp; dessert
                    </span>
                  </div>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {suggestions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onAdd(s)}
                        className="card-paper flex w-[138px] shrink-0 items-center gap-2 rounded-xl p-2 text-left transition-transform active:scale-95 cursor-pointer"
                      >
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#1C1917]/10">
                          <Image
                            src={s.image_url}
                            alt={s.plat}
                            fill
                            sizes="40px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-bold text-[#1C1917]">
                            {s.plat}
                            {s.variante !== "Standard" ? ` · ${s.variante}` : ""}
                          </p>
                          <p className="tabular-nums text-[11px] font-semibold text-[#D94826]">
                            + {formatFcfa(s.prix_client_fcfa)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Note facultative */}
              <div>
                <label htmlFor="cart-note" className="block text-[12px] font-semibold text-[#1C1917]">
                  Précision pour le resto (optionnel)
                </label>
                <input
                  id="cart-note"
                  type="text"
                  maxLength={280}
                  placeholder="Ex. sans piment, sauce à part..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#1C1917]/20 bg-[#FFFDF9] px-3 py-2 text-[13px] text-[#1C1917] placeholder:text-[#57534E]/60 focus:border-[#D94826] focus:outline-none"
                />
              </div>

              {/* Récapitulatif prix */}
              <div className="card-paper space-y-2 rounded-2xl p-4">
                <div className="flex justify-between text-[13px]">
                  <span className="text-[#57534E]">Sous-total articles</span>
                  <span className="tabular-nums font-semibold text-[#1C1917]">
                    {formatFcfa(sousTotal)}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3 text-[13px]">
                  <span className="shrink-0 text-[#57534E]">Livraison en chambre</span>
                  {firstDeliveryFree ? (
                    <div className="text-right">
                      <span className="tabular-nums whitespace-nowrap font-bold text-[#15803D]">
                        <s className="mr-1.5 font-normal text-[#57534E]">500 F</s>
                        0 F · Offert
                      </span>
                      <p className="text-[11px] font-medium text-[#15803D]">
                        1re commande VIP
                      </p>
                    </div>
                  ) : (
                    <span className="tabular-nums whitespace-nowrap font-semibold text-[#1C1917]">
                      {formatFcfa(deliveryFee)}
                    </span>
                  )}
                </div>
                <div className="border-t border-dashed border-[#1C1917]/20 pt-2 flex items-center justify-between">
                  <span className="font-bold text-[15px] text-[#1C1917]">Total à payer</span>
                  <span className="tabular-nums font-display text-[22px] text-[#D94826]">
                    {formatFcfa(totalFcfa)}
                  </span>
                </div>
              </div>

              {/* Étapes de paiement Wave */}
              <div className="card-paper space-y-3 rounded-2xl p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-bold text-[#1C1917]">
                    1. Paie sur Wave
                  </h3>
                  <span className="rounded-full bg-[#EAB308] px-2 py-0.5 text-[10px] font-bold text-[#1C1917]">
                    100 % d&apos;avance
                  </span>
                </div>
                <a
                  href={waveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#1C1917] bg-[#1C1917] px-4 py-2.5 text-[14px] font-bold text-[#FFFDF9] transition-colors hover:bg-[#322C28]"
                >
                  <span>Envoyer {formatFcfa(totalFcfa)} via Wave</span>
                  <ExternalLink className="h-4 w-4" />
                </a>

                {/* Étape 2 : Capture obligatoire */}
                <div className="pt-1">
                  <p className="text-[13px] font-bold text-[#1C1917]">
                    2. Capture d&apos;écran Wave <span className="text-[#D94826]">*</span>
                  </p>
                  <label className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[#1C1917]/35 bg-[#F7F3EB] p-3 hover:border-[#D94826]">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                    {capturePreview ? (
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#1C1917]/20">
                        <Image
                          src={capturePreview}
                          alt="Aperçu capture Wave"
                          fill
                          sizes="48px"
                          className="object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FFFDF9] border border-[#1C1917]/15">
                        <ImagePlus className="h-5 w-5 text-[#D94826]" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-[#1C1917]">
                        {captureFile ? captureFile.name : "Importer la capture du reçu"}
                      </p>
                      <p className="text-[11px] text-[#57534E]">JPG, PNG ou WebP · max 5 Mo</p>
                    </div>
                  </label>
                </div>

                {/* Étape 3 : wave_tx_id obligatoire + mini-guide visuel */}
                <div className="pt-1">
                  <label
                    htmlFor="wave-tx-id"
                    className="block text-[13px] font-bold text-[#1C1917]"
                  >
                    3. ID de transaction Wave <span className="text-[#D94826]">*</span>
                  </label>
                  <input
                    id="wave-tx-id"
                    type="text"
                    required
                    placeholder="Ex. T48X9K2M"
                    value={waveTxId}
                    onChange={(e) => setWaveTxId(e.target.value.toUpperCase())}
                    className="tabular-nums mt-1.5 w-full rounded-xl border border-[#1C1917]/25 bg-[#FFFDF9] px-3.5 py-2.5 text-[14px] font-semibold uppercase tracking-wide text-[#1C1917] placeholder:font-normal placeholder:normal-case placeholder:text-[#57534E]/60 focus:border-[#D94826] focus:outline-none"
                  />

                  {/* Mini-guide visuel du reçu Wave */}
                  <div className="mt-2 rounded-xl border border-[#1C1917]/12 bg-[#F7F3EB] p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Où trouver l&apos;ID sur ton reçu Wave&nbsp;?
                    </p>
                    <div className="mt-1.5 rounded-lg border border-[#1C1917]/10 bg-[#FFFDF9] px-3 py-2 text-[11px]">
                      <div className="flex justify-between text-[#57534E]">
                        <span>Montant envoyé</span>
                        <span className="tabular-nums font-semibold text-[#1C1917]">
                          {formatFcfa(totalFcfa)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-[#57534E]">ID de transaction</span>
                        <span className="tabular-nums rounded-md border-2 border-[#D94826] bg-[#D94826]/10 px-1.5 py-0.5 font-bold text-[#D94826]">
                          T48X9K2M
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-[#D94826]/40 bg-[#D94826]/10 px-3 py-2.5 text-[12px] font-medium text-[#9F2C14]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full border-2 border-[#1C1917] bg-[#D94826] px-5 py-3.5 text-[15px] font-bold text-[#FFFDF9] shadow-[0_3px_0_#1C1917] transition-all hover:bg-[#BE3B1D] active:translate-y-[1px] active:shadow-[0_1px_0_#1C1917] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? "Validation en cours..."
                  : `Valider ma commande · ${formatFcfa(totalFcfa)}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

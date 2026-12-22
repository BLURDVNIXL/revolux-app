import { NextResponse } from "next/server";
import { getServerCatalog, isValidIvorianPhone, normalizePhone } from "@/lib/catalog";
import {
  createOrderRecord,
  isSupabaseConfigured,
  isWaveTxIdUsed,
  uploadCaptureImage,
  upsertProfile,
} from "@/lib/supabase";
import { DELIVERY_FEE_FCFA, type CartItem, type OrderItemLine } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_CAPTURE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  try {
    const formData = await request.formData();

    const rawPhone = String(formData.get("telephone") || "");
    const nomPrenom = String(formData.get("nom_prenom") || "").trim();
    const site = String(formData.get("site") || "").trim();
    const chambre = String(formData.get("chambre") || "").trim();
    const waveTxId = String(formData.get("wave_tx_id") || "").trim().toUpperCase();
    const note = String(formData.get("note") || "").trim().slice(0, 280);
    const itemsRaw = String(formData.get("items") || "[]");
    const capture = formData.get("capture");

    const tel = normalizePhone(rawPhone);
    if (!isValidIvorianPhone(tel)) {
      return NextResponse.json({ error: "Numéro WhatsApp invalide (10 chiffres)." }, { status: 400 });
    }
    if (nomPrenom.length < 2 || !site || chambre.length < 1) {
      return NextResponse.json(
        { error: "Complète ton profil (nom, site et chambre) avant de commander." },
        { status: 400 }
      );
    }
    if (waveTxId.length < 4 || !/^[A-Z0-9-]+$/.test(waveTxId)) {
      return NextResponse.json(
        { error: "Renseigne l'ID de transaction Wave exact (ex. T48X9K2M)." },
        { status: 400 }
      );
    }

    if (!(capture instanceof File) || capture.size === 0) {
      return NextResponse.json(
        { error: "Ajoute obligatoirement la capture d'écran de ton paiement Wave." },
        { status: 400 }
      );
    }
    if (capture.size > MAX_CAPTURE_BYTES) {
      return NextResponse.json(
        { error: "La capture dépasse 5 Mo. Choisis une image plus légère." },
        { status: 400 }
      );
    }
    if (capture.type && !ALLOWED_MIME.has(capture.type)) {
      return NextResponse.json(
        { error: "Format non accepté. Utilise JPG, PNG ou WebP." },
        { status: 400 }
      );
    }

    let requestedItems: CartItem[] = [];
    try {
      const parsed = JSON.parse(itemsRaw);
      if (Array.isArray(parsed)) {
        requestedItems = parsed;
      }
    } catch {
      return NextResponse.json({ error: "Format de panier invalide." }, { status: 400 });
    }

    if (requestedItems.length === 0) {
      return NextResponse.json({ error: "Ton panier est vide." }, { status: 400 });
    }

    // Verrou 1 : contrôle d'unicité de l'identifiant Wave
    if (await isWaveTxIdUsed(waveTxId)) {
      return NextResponse.json(
        { error: "Cet ID de transaction Wave a déjà été utilisé pour une autre commande." },
        { status: 409 }
      );
    }

    // Verrou 3 : recalcul intégral des prix côté serveur (jamais confiance aux prix du client)
    const catalogById = new Map(getServerCatalog().map((p) => [p.id, p]));
    const verifiedLines: OrderItemLine[] = [];
    let sousTotal = 0;

    for (const entry of requestedItems) {
      const qty = Number(entry?.quantite);
      if (!entry?.id || !Number.isInteger(qty) || qty < 1 || qty > 20) {
        return NextResponse.json(
          { error: "Quantité d'article invalide dans le panier." },
          { status: 400 }
        );
      }
      const catalogItem = catalogById.get(entry.id);
      if (!catalogItem || !catalogItem.disponible) {
        return NextResponse.json(
          { error: `Un article du panier n'est plus disponible (${entry.id}).` },
          { status: 400 }
        );
      }
      const totalLigne = catalogItem.prix_client_fcfa * qty;
      sousTotal += totalLigne;
      verifiedLines.push({
        id: catalogItem.id,
        restaurant: catalogItem.restaurant,
        plat: catalogItem.plat,
        variante: catalogItem.variante,
        quantite: qty,
        prix_unitaire_fcfa: catalogItem.prix_client_fcfa,
        total_ligne_fcfa: totalLigne,
      });
    }

    // Met à jour / crée le profil (FK obligatoire dans Supabase + détection VIP serveur)
    const profile = await upsertProfile({
      telephone: tel,
      nom_prenom: nomPrenom,
      site,
      chambre,
    });

    const livraisonOfferteVip = profile.first_delivery_free;
    const fraisLivraison = livraisonOfferteVip ? 0 : DELIVERY_FEE_FCFA;
    const totalFcfa = sousTotal + fraisLivraison;

    const buffer = Buffer.from(await capture.arrayBuffer());
    const captureUrl = await uploadCaptureImage(
      capture.name || "wave-proof.jpg",
      buffer,
      capture.type || "image/jpeg"
    );

    const order = await createOrderRecord({
      telephone: tel,
      nom_prenom: nomPrenom,
      site,
      chambre,
      items: verifiedLines,
      sous_total_fcfa: sousTotal,
      frais_livraison_fcfa: fraisLivraison,
      livraison_offerte_vip: livraisonOfferteVip,
      total_fcfa: totalFcfa,
      wave_tx_id: waveTxId,
      capture_url: captureUrl,
      note,
    });

    return NextResponse.json(
      {
        mode: isSupabaseConfigured() ? "supabase" : "demo",
        order,
        profile,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message === "DUPLICATE_TX") {
      return NextResponse.json(
        { error: "Cet ID de transaction Wave a déjà été enregistré." },
        { status: 409 }
      );
    }
    console.error("[POST /api/orders]", err);
    return NextResponse.json(
      { error: "Erreur serveur lors de la validation de la commande." },
      { status: 500 }
    );
  }
}

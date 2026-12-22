import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getServerCatalog, RESTAURANTS } from "@/lib/catalog";
import {
  extractRefusReason,
  getAllDemoOrders,
  getSupabaseAdmin,
  isSupabaseConfigured,
} from "@/lib/supabase";
import type { OrderItemLine, OrderRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

interface AdminOrderView extends OrderRecord {
  signed_capture_url: string | null;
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

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
  }

  try {
    const client = getSupabaseAdmin();
    let rawOrders: OrderRecord[] = [];

    if (client) {
      const { data, error } = await client
        .from("commandes")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        return NextResponse.json(
          { error: `Erreur Supabase lecture commandes: ${error.message}` },
          { status: 500 }
        );
      }

      rawOrders = (data || []).map((row) => {
        const { cleanNote, motifRefus } = extractRefusReason(
          row.note as string | null,
          row.motif_refus as string | null | undefined
        );
        return {
          id: row.id,
          reference: row.reference,
          session_id: row.session_id,
          telephone: row.telephone,
          nom_prenom: row.nom_prenom,
          site: row.site,
          chambre: row.chambre,
          items: (row.items_json || []) as OrderItemLine[],
          sous_total_fcfa: row.sous_total_fcfa,
          frais_livraison_fcfa: row.frais_livraison_fcfa,
          livraison_offerte_vip: Boolean(row.livraison_offerte_vip),
          total_fcfa: row.total_fcfa,
          wave_tx_id: row.wave_tx_id,
          capture_url: row.capture_url,
          note: cleanNote,
          motif_refus: motifRefus,
          statut: row.statut,
          created_at: row.created_at,
        };
      });
    } else {
      rawOrders = getAllDemoOrders();
    }

    // Génère des URLs signées privées (1h) pour chaque capture stockée dans Supabase Storage
    const orders: AdminOrderView[] = await Promise.all(
      rawOrders.map(async (order) => {
        let signedCaptureUrl: string | null = null;
        if (
          client &&
          order.capture_url &&
          !order.capture_url.startsWith("demo-capture://") &&
          !order.capture_url.startsWith("http")
        ) {
          const { data: signed } = await client.storage
            .from("captures-wave")
            .createSignedUrl(order.capture_url, 3600);
          signedCaptureUrl = signed?.signedUrl || null;
        }
        return { ...order, signed_capture_url: signedCaptureUrl };
      })
    );

    const catalogById = new Map(getServerCatalog().map((p) => [p.id, p]));
    const phoneByResto = new Map(RESTAURANTS.map((r) => [r.nom, r.telephone]));

    let enAttenteCount = 0;
    let valideesCount = 0;
    let livreesCount = 0;
    let aPayerRestosFcfa = 0;
    let commissionsFcfa = 0;
    let livraisonsEncaisseesFcfa = 0;
    let totalEncaisseValideFcfa = 0;

    const kitchenMap = new Map<string, Map<string, KitchenDishRecap>>();

    for (const order of orders) {
      if (order.statut === "en_attente") enAttenteCount += 1;
      if (order.statut === "validee") valideesCount += 1;
      if (order.statut === "livree") livreesCount += 1;

      if (order.statut === "validee" || order.statut === "livree") {
        totalEncaisseValideFcfa += order.total_fcfa;
        livraisonsEncaisseesFcfa += order.frais_livraison_fcfa;

        for (const line of order.items) {
          const catItem = catalogById.get(line.id);
          const unitResto = catItem
            ? catItem.prix_resto_fcfa
            : Math.max(0, line.prix_unitaire_fcfa - 500);
          const unitCom = catItem
            ? catItem.commission_fcfa
            : Math.max(0, line.prix_unitaire_fcfa - unitResto);

          aPayerRestosFcfa += unitResto * line.quantite;
          commissionsFcfa += unitCom * line.quantite;

          // Le récapitulatif Cuisine actif regroupe uniquement les commandes "validee" (à envoyer en cuisine)
          if (order.statut === "validee") {
            let restoDishes = kitchenMap.get(line.restaurant);
            if (!restoDishes) {
              restoDishes = new Map<string, KitchenDishRecap>();
              kitchenMap.set(line.restaurant, restoDishes);
            }
            const existing = restoDishes.get(line.id);
            if (existing) {
              existing.quantite += line.quantite;
              existing.total_resto_fcfa += unitResto * line.quantite;
            } else {
              restoDishes.set(line.id, {
                id: line.id,
                plat: line.plat,
                variante: line.variante,
                quantite: line.quantite,
                prix_resto_unitaire: unitResto,
                total_resto_fcfa: unitResto * line.quantite,
              });
            }
          }
        }
      }
    }

    const cuisineParResto: RestaurantRecap[] = Array.from(kitchenMap.entries()).map(
      ([restoName, dishMap]) => {
        const plats = Array.from(dishMap.values()).sort((a, b) => b.quantite - a.quantite);
        const totalArticles = plats.reduce((s, p) => s + p.quantite, 0);
        const aPayer = plats.reduce((s, p) => s + p.total_resto_fcfa, 0);
        const com = plats.reduce((s, p) => {
          const catItem = catalogById.get(p.id);
          return s + (catItem ? catItem.commission_fcfa : 500) * p.quantite;
        }, 0);
        return {
          restaurant: restoName,
          telephone: phoneByResto.get(restoName) || "",
          total_articles: totalArticles,
          a_payer_resto_fcfa: aPayer,
          commission_fcfa: com,
          plats,
        };
      }
    );

    return NextResponse.json({
      mode: isSupabaseConfigured() ? "supabase" : "demo",
      kpis: {
        total_commandes: orders.length,
        en_attente: enAttenteCount,
        validees: valideesCount,
        livrees: livreesCount,
        total_encaisse_fcfa: totalEncaisseValideFcfa,
        a_payer_restos_fcfa: aPayerRestosFcfa,
        commissions_fcfa: commissionsFcfa,
        livraisons_fcfa: livraisonsEncaisseesFcfa,
        marge_nette_fcfa: commissionsFcfa + livraisonsEncaisseesFcfa,
      },
      cuisine: cuisineParResto,
      orders,
    });
  } catch (err) {
    console.error("[GET /api/admin/orders]", err);
    return NextResponse.json({ error: "Erreur serveur admin." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getActiveSession, getPublicCatalog, RESTAURANTS } from "@/lib/catalog";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type { MenuItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = getActiveSession();
    const waveUrl =
      process.env.NEXT_PUBLIC_WAVE_PAYMENT_URL ||
      "https://pay.wave.com/m/M_ci_wzNbs8yP9xJO/c/ci/";
    const client = getSupabaseAdmin();

    // En production Supabase, on lit uniquement les colonnes publiques (jamais prix_resto_fcfa ni commission_fcfa)
    if (client) {
      const { data: plats, error } = await client
        .from("plats")
        .select(
          "id, restaurant_id, restaurant, categorie, plat, variante, description, image_url, prix_client_fcfa, is_upsell, disponible"
        )
        .eq("disponible", true)
        .order("restaurant")
        .order("categorie");

      if (!error && plats && plats.length > 0) {
        const starIds = new Set(getPublicCatalog().filter((p) => p.is_star).map((p) => p.id));
        const items: MenuItem[] = plats.map((p) => ({
          id: p.id,
          restaurant_id: p.restaurant_id,
          restaurant: p.restaurant,
          categorie: p.categorie,
          plat: p.plat,
          variante: p.variante,
          description: p.description,
          image_url: p.image_url,
          prix_client_fcfa: p.prix_client_fcfa,
          is_upsell: p.is_upsell,
          is_star: starIds.has(p.id),
          disponible: p.disponible,
        }));

        return NextResponse.json({
          mode: "supabase",
          restaurants: RESTAURANTS,
          session,
          wave_url: waveUrl,
          items,
        });
      }
    }

    return NextResponse.json({
      mode: isSupabaseConfigured() ? "supabase-fallback" : "demo",
      restaurants: RESTAURANTS,
      session,
      wave_url: waveUrl,
      items: getPublicCatalog(),
    });
  } catch (err) {
    console.error("[GET /api/menu]", err);
    return NextResponse.json(
      { error: "Impossible de charger le menu Revolux." },
      { status: 500 }
    );
  }
}

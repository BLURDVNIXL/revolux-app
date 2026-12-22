import { NextResponse } from "next/server";
import { isValidIvorianPhone } from "@/lib/catalog";
import { getOrdersByPhone, getProfileByPhone, isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawPhone = searchParams.get("telephone") || "";

    if (!isValidIvorianPhone(rawPhone)) {
      return NextResponse.json(
        { error: "Numéro WhatsApp invalide." },
        { status: 400 }
      );
    }

    const [orders, profile] = await Promise.all([
      getOrdersByPhone(rawPhone),
      getProfileByPhone(rawPhone),
    ]);

    const nbValidees = profile?.nb_commandes_validees ?? 0;

    return NextResponse.json({
      mode: isSupabaseConfigured() ? "supabase" : "demo",
      orders,
      tampon_count: Math.min(3, nbValidees % 4),
      nb_commandes_validees: nbValidees,
      is_vip: profile?.is_vip ?? false,
      first_delivery_free: profile?.first_delivery_free ?? false,
    });
  } catch (err) {
    console.error("[GET /api/orders/mine]", err);
    return NextResponse.json(
      { error: "Impossible de charger tes commandes." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { isValidIvorianPhone, normalizePhone } from "@/lib/catalog";
import { getProfileByPhone, isSupabaseConfigured, upsertProfile } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawPhone = searchParams.get("telephone") || "";
    if (!isValidIvorianPhone(rawPhone)) {
      return NextResponse.json(
        { error: "Numéro WhatsApp invalide (10 chiffres attendus, ex. 0700000000)." },
        { status: 400 }
      );
    }

    const profile = await getProfileByPhone(rawPhone);
    return NextResponse.json({
      mode: isSupabaseConfigured() ? "supabase" : "demo",
      found: Boolean(profile),
      profile,
    });
  } catch (err) {
    console.error("[GET /api/profile]", err);
    return NextResponse.json(
      { error: "Erreur lors de la vérification du profil." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      telephone?: string;
      nom_prenom?: string;
      site?: string;
      chambre?: string;
    };

    const nomPrenom = (body.nom_prenom || "").trim();
    const site = (body.site || "").trim();
    const chambre = (body.chambre || "").trim();
    const tel = normalizePhone(body.telephone || "");

    if (nomPrenom.length < 2) {
      return NextResponse.json({ error: "Indique ton nom et prénom." }, { status: 400 });
    }
    if (!site) {
      return NextResponse.json({ error: "Choisis ton site INP-HB." }, { status: 400 });
    }
    if (!isValidIvorianPhone(tel)) {
      return NextResponse.json(
        { error: "Numéro WhatsApp invalide (10 chiffres attendus, ex. 0700000000)." },
        { status: 400 }
      );
    }
    if (chambre.length < 1) {
      return NextResponse.json(
        { error: "Indique ton bâtiment / numéro de chambre." },
        { status: 400 }
      );
    }

    const profile = await upsertProfile({
      telephone: tel,
      nom_prenom: nomPrenom,
      site,
      chambre,
    });

    return NextResponse.json({
      mode: isSupabaseConfigured() ? "supabase" : "demo",
      profile,
    });
  } catch (err) {
    console.error("[POST /api/profile]", err);
    return NextResponse.json(
      { error: "Impossible d'enregistrer ton profil." },
      { status: 500 }
    );
  }
}

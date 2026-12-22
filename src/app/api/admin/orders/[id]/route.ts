import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  attachRefusReason,
  deleteDemoOrder,
  extractRefusReason,
  getSupabaseAdmin,
  updateDemoOrderStatus,
} from "@/lib/supabase";
import type { OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_STATUSES = new Set<OrderStatus>(["en_attente", "validee", "livree", "refusee"]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await request.json()) as { statut?: string; motif_refus?: string };
    const newStatus = body.statut as OrderStatus;
    const motifRefus = (body.motif_refus || "").trim().slice(0, 240);

    if (!id || !VALID_STATUSES.has(newStatus)) {
      return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
    }
    if (newStatus === "refusee" && motifRefus.length < 2) {
      return NextResponse.json(
        { error: "Indique un motif de refus pour prévenir le client." },
        { status: 400 }
      );
    }

    const client = getSupabaseAdmin();

    if (client) {
      const { data: current, error: readErr } = await client
        .from("commandes")
        .select("id, telephone, statut, note")
        .eq("id", id)
        .maybeSingle();

      if (readErr) {
        return NextResponse.json({ error: readErr.message }, { status: 500 });
      }
      if (!current) {
        return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
      }

      const previousStatus = current.statut as OrderStatus;
      const { cleanNote } = extractRefusReason(current.note as string | null, null);
      const nextMotif = newStatus === "refusee" ? motifRefus : "";

      // Essaie d'écrire dans la colonne dédiée motif_refus ; si elle n'existe pas encore, replie proprement dans note
      const { error: updErr } = await client
        .from("commandes")
        .update({ statut: newStatus, motif_refus: nextMotif, note: cleanNote })
        .eq("id", id);

      if (updErr) {
        const missingCol =
          updErr.code === "42703" || (updErr.message || "").includes("motif_refus");
        if (!missingCol) {
          return NextResponse.json({ error: updErr.message }, { status: 500 });
        }

        const fallbackNote =
          newStatus === "refusee" ? attachRefusReason(cleanNote, motifRefus) : cleanNote;
        const { error: fbErr } = await client
          .from("commandes")
          .update({ statut: newStatus, note: fallbackNote })
          .eq("id", id);

        if (fbErr) {
          return NextResponse.json({ error: fbErr.message }, { status: 500 });
        }
      }

      if (previousStatus !== newStatus) {
        const wasCounted = previousStatus === "validee" || previousStatus === "livree";
        const isNowCounted = newStatus === "validee" || newStatus === "livree";

        if (wasCounted !== isNowCounted) {
          const { data: prof } = await client
            .from("clients_vip")
            .select("nb_commandes_validees")
            .eq("telephone", current.telephone)
            .maybeSingle();

          const currentCount = Number(prof?.nb_commandes_validees || 0);
          const nextCount = isNowCounted ? currentCount + 1 : Math.max(0, currentCount - 1);

          await client
            .from("clients_vip")
            .update({
              nb_commandes_validees: nextCount,
              updated_at: new Date().toISOString(),
            })
            .eq("telephone", current.telephone);
        }
      }

      return NextResponse.json({
        ok: true,
        id,
        statut: newStatus,
        motif_refus: nextMotif || null,
        previous: previousStatus,
      });
    }

    const demoResult = updateDemoOrderStatus(id, newStatus, motifRefus);
    if (!demoResult) {
      return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      id,
      statut: demoResult.order.statut,
      motif_refus: demoResult.order.motif_refus || null,
      previous: demoResult.previousStatus,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/orders/[id]]", err);
    return NextResponse.json({ error: "Impossible de mettre à jour le statut." }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: "Identifiant manquant." }, { status: 400 });
    }

    const client = getSupabaseAdmin();

    if (client) {
      const { data: current, error: readErr } = await client
        .from("commandes")
        .select("id, telephone, statut, capture_url")
        .eq("id", id)
        .maybeSingle();

      if (readErr) {
        return NextResponse.json({ error: readErr.message }, { status: 500 });
      }
      if (!current) {
        return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
      }

      const { error: delErr } = await client.from("commandes").delete().eq("id", id);
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
      }

      // Nettoie la capture Wave associée dans Storage si elle existe
      const capturePath = String(current.capture_url || "");
      if (
        capturePath &&
        !capturePath.startsWith("demo-capture://") &&
        !capturePath.startsWith("http")
      ) {
        await client.storage.from("captures-wave").remove([capturePath]).catch(() => {});
      }

      // Réajuste la carte tampon si la commande supprimée avait été comptabilisée
      if (current.statut === "validee" || current.statut === "livree") {
        const { data: prof } = await client
          .from("clients_vip")
          .select("nb_commandes_validees")
          .eq("telephone", current.telephone)
          .maybeSingle();

        const currentCount = Number(prof?.nb_commandes_validees || 0);
        await client
          .from("clients_vip")
          .update({
            nb_commandes_validees: Math.max(0, currentCount - 1),
            updated_at: new Date().toISOString(),
          })
          .eq("telephone", current.telephone);
      }

      return NextResponse.json({ ok: true, deletedId: id });
    }

    const removed = deleteDemoOrder(id);
    if (!removed) {
      return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("[DELETE /api/admin/orders/[id]]", err);
    return NextResponse.json({ error: "Impossible de supprimer la commande." }, { status: 500 });
  }
}

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getActiveSession, getVipMap, normalizePhone } from "./catalog";
import type { OrderItemLine, OrderRecord, UserProfile } from "./types";

const DEMO_DB_PATH = "/tmp/revolux-demo-db.json";
const REFUS_MARKER = "\n[REFUS] ";

export function extractRefusReason(
  rawNote: string | null | undefined,
  rawMotif?: string | null
): { cleanNote: string; motifRefus: string | null } {
  const noteStr = rawNote || "";
  const markerIdx = noteStr.indexOf("[REFUS] ");
  let extracted: string | null = null;
  let cleanNote = noteStr;

  if (markerIdx !== -1) {
    cleanNote = noteStr.slice(0, markerIdx).trim();
    extracted = noteStr.slice(markerIdx + "[REFUS] ".length).trim() || null;
  }

  const finalMotif = (rawMotif || "").trim() || extracted;
  return { cleanNote, motifRefus: finalMotif };
}

export function attachRefusReason(rawNote: string | null | undefined, motif: string): string {
  const { cleanNote } = extractRefusReason(rawNote, null);
  const trimmedMotif = motif.trim();
  if (!trimmedMotif) return cleanNote;
  return cleanNote ? `${cleanNote}${REFUS_MARKER}${trimmedMotif}` : `[REFUS] ${trimmedMotif}`;
}

interface DemoDbShape {
  profiles: Record<
    string,
    {
      telephone: string;
      nom_prenom: string;
      site: string;
      chambre: string;
      is_vip: boolean;
      segment: string | null;
      nb_commandes_validees: number;
      updated_at: string;
    }
  >;
  orders: OrderRecord[];
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

let supabaseAdmin: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseAdmin) {
    supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
  }
  return supabaseAdmin;
}

function readDemoDb(): DemoDbShape {
  try {
    if (fs.existsSync(DEMO_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DEMO_DB_PATH, "utf-8")) as DemoDbShape;
      if (parsed && parsed.profiles && Array.isArray(parsed.orders)) {
        return parsed;
      }
    }
  } catch {
    // Recrée un store propre si le fichier temporaire est corrompu
  }

  const seededProfiles: DemoDbShape["profiles"] = {};
  for (const [tel, lead] of getVipMap().entries()) {
    seededProfiles[tel] = {
      telephone: tel,
      nom_prenom: "",
      site: lead.site,
      chambre: "",
      is_vip: true,
      segment: lead.segment,
      nb_commandes_validees: 0,
      updated_at: new Date().toISOString(),
    };
  }

  const fresh: DemoDbShape = { profiles: seededProfiles, orders: [] };
  writeDemoDb(fresh);
  return fresh;
}

function writeDemoDb(db: DemoDbShape): void {
  fs.mkdirSync(path.dirname(DEMO_DB_PATH), { recursive: true });
  fs.writeFileSync(DEMO_DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

function toUserProfile(row: {
  telephone: string;
  nom_prenom: string | null;
  site: string;
  chambre: string | null;
  is_vip: boolean;
  segment: string | null;
  nb_commandes_validees: number;
}): UserProfile {
  return {
    telephone: row.telephone,
    nom_prenom: row.nom_prenom || "",
    site: row.site || "INP Sud",
    chambre: row.chambre || "",
    is_vip: Boolean(row.is_vip),
    segment: row.segment || null,
    nb_commandes_validees: Number(row.nb_commandes_validees || 0),
    first_delivery_free: Boolean(row.is_vip) && Number(row.nb_commandes_validees || 0) === 0,
  };
}

export async function getProfileByPhone(rawPhone: string): Promise<UserProfile | null> {
  const tel = normalizePhone(rawPhone);
  const vipLead = getVipMap().get(tel);
  const client = getSupabaseAdmin();

  if (client) {
    const { data, error } = await client
      .from("clients_vip")
      .select("telephone, nom_prenom, site, chambre, is_vip, segment, nb_commandes_validees")
      .eq("telephone", tel)
      .maybeSingle();

    if (error) {
      throw new Error(`Erreur Supabase lecture profil: ${error.message}`);
    }
    if (data) return toUserProfile(data);
    if (vipLead) {
      return toUserProfile({
        telephone: tel,
        nom_prenom: "",
        site: vipLead.site,
        chambre: "",
        is_vip: true,
        segment: vipLead.segment,
        nb_commandes_validees: 0,
      });
    }
    return null;
  }

  const db = readDemoDb();
  const existing = db.profiles[tel];
  if (existing) return toUserProfile(existing);
  if (vipLead) {
    return toUserProfile({
      telephone: tel,
      nom_prenom: "",
      site: vipLead.site,
      chambre: "",
      is_vip: true,
      segment: vipLead.segment,
      nb_commandes_validees: 0,
    });
  }
  return null;
}

export async function upsertProfile(input: {
  telephone: string;
  nom_prenom: string;
  site: string;
  chambre: string;
}): Promise<UserProfile> {
  const tel = normalizePhone(input.telephone);
  const vipLead = getVipMap().get(tel);
  const client = getSupabaseAdmin();

  if (client) {
    const { data: existing } = await client
      .from("clients_vip")
      .select("telephone, is_vip, segment, nb_commandes_validees")
      .eq("telephone", tel)
      .maybeSingle();

    const isVip = Boolean(existing?.is_vip || vipLead);
    const segment = existing?.segment ?? vipLead?.segment ?? null;
    const nbValidees = existing?.nb_commandes_validees ?? 0;

    const { data, error } = await client
      .from("clients_vip")
      .upsert(
        {
          telephone: tel,
          nom_prenom: input.nom_prenom.trim(),
          site: input.site.trim(),
          chambre: input.chambre.trim(),
          is_vip: isVip,
          segment,
          nb_commandes_validees: nbValidees,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "telephone" }
      )
      .select("telephone, nom_prenom, site, chambre, is_vip, segment, nb_commandes_validees")
      .single();

    if (error || !data) {
      throw new Error(`Erreur Supabase sauvegarde profil: ${error?.message || "vide"}`);
    }
    return toUserProfile(data);
  }

  const db = readDemoDb();
  const prev = db.profiles[tel];
  const record = {
    telephone: tel,
    nom_prenom: input.nom_prenom.trim(),
    site: input.site.trim(),
    chambre: input.chambre.trim(),
    is_vip: Boolean(prev?.is_vip || vipLead),
    segment: prev?.segment ?? vipLead?.segment ?? null,
    nb_commandes_validees: prev?.nb_commandes_validees ?? 0,
    updated_at: new Date().toISOString(),
  };
  db.profiles[tel] = record;
  writeDemoDb(db);
  return toUserProfile(record);
}

export async function isWaveTxIdUsed(waveTxId: string): Promise<boolean> {
  const cleanTx = waveTxId.trim().toUpperCase();
  const client = getSupabaseAdmin();

  if (client) {
    const { data, error } = await client
      .from("commandes")
      .select("id")
      .ilike("wave_tx_id", cleanTx)
      .limit(1);
    if (error) {
      throw new Error(`Erreur vérification wave_tx_id: ${error.message}`);
    }
    return Boolean(data && data.length > 0);
  }

  const db = readDemoDb();
  return db.orders.some((o) => o.wave_tx_id.trim().toUpperCase() === cleanTx);
}

export async function uploadCaptureImage(
  fileName: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const client = getSupabaseAdmin();
  if (client) {
    const ext = fileName.includes(".") ? fileName.split(".").pop() : "jpg";
    const storagePath = `v0/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error } = await client.storage
      .from("captures-wave")
      .upload(storagePath, buffer, { contentType, upsert: false });
    if (error) {
      throw new Error(`Échec upload capture Wave: ${error.message}`);
    }
    return storagePath;
  }

  // En mode Démo : on stocke un identifiant léger sans saturer /tmp avec des base64 géants
  const shortHash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 10);
  return `demo-capture://${shortHash}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
}

export async function createOrderRecord(params: {
  telephone: string;
  nom_prenom: string;
  site: string;
  chambre: string;
  items: OrderItemLine[];
  sous_total_fcfa: number;
  frais_livraison_fcfa: number;
  livraison_offerte_vip: boolean;
  total_fcfa: number;
  wave_tx_id: string;
  capture_url: string;
  note: string;
}): Promise<OrderRecord> {
  const session = getActiveSession();
  const cleanTx = params.wave_tx_id.trim().toUpperCase();
  const tel = normalizePhone(params.telephone);
  const reference = `RVX-${String(Math.floor(1000 + Math.random() * 9000))}-${cleanTx.slice(-4).padStart(4, "X")}`;
  const client = getSupabaseAdmin();

  if (client) {
    const { data, error } = await client
      .from("commandes")
      .insert({
        reference,
        session_id: session.id,
        telephone: tel,
        nom_prenom: params.nom_prenom,
        site: params.site,
        chambre: params.chambre,
        items_json: params.items,
        sous_total_fcfa: params.sous_total_fcfa,
        frais_livraison_fcfa: params.frais_livraison_fcfa,
        livraison_offerte_vip: params.livraison_offerte_vip,
        total_fcfa: params.total_fcfa,
        wave_tx_id: cleanTx,
        capture_url: params.capture_url,
        note: params.note,
        statut: "en_attente",
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        const dup = new Error("DUPLICATE_TX");
        throw dup;
      }
      throw new Error(`Erreur création commande Supabase: ${error.message}`);
    }

    return {
      id: data.id,
      reference: data.reference,
      session_id: data.session_id,
      telephone: data.telephone,
      nom_prenom: data.nom_prenom,
      site: data.site,
      chambre: data.chambre,
      items: data.items_json as OrderItemLine[],
      sous_total_fcfa: data.sous_total_fcfa,
      frais_livraison_fcfa: data.frais_livraison_fcfa,
      livraison_offerte_vip: data.livraison_offerte_vip,
      total_fcfa: data.total_fcfa,
      wave_tx_id: data.wave_tx_id,
      capture_url: data.capture_url,
      note: data.note || "",
      statut: data.statut,
      created_at: data.created_at,
    };
  }

  const db = readDemoDb();
  if (db.orders.some((o) => o.wave_tx_id.trim().toUpperCase() === cleanTx)) {
    throw new Error("DUPLICATE_TX");
  }

  const order: OrderRecord = {
    id: crypto.randomUUID(),
    reference,
    session_id: session.id,
    telephone: tel,
    nom_prenom: params.nom_prenom,
    site: params.site,
    chambre: params.chambre,
    items: params.items,
    sous_total_fcfa: params.sous_total_fcfa,
    frais_livraison_fcfa: params.frais_livraison_fcfa,
    livraison_offerte_vip: params.livraison_offerte_vip,
    total_fcfa: params.total_fcfa,
    wave_tx_id: cleanTx,
    capture_url: params.capture_url,
    note: params.note,
    statut: "en_attente",
    created_at: new Date().toISOString(),
  };

  db.orders.unshift(order);
  writeDemoDb(db);
  return order;
}

export async function getOrdersByPhone(rawPhone: string): Promise<OrderRecord[]> {
  const tel = normalizePhone(rawPhone);
  const client = getSupabaseAdmin();

  if (client) {
    const { data, error } = await client
      .from("commandes")
      .select("*")
      .eq("telephone", tel)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(`Erreur lecture commandes Supabase: ${error.message}`);
    }

    return (data || []).map((row) => {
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
        livraison_offerte_vip: row.livraison_offerte_vip,
        total_fcfa: row.total_fcfa,
        wave_tx_id: row.wave_tx_id,
        capture_url: row.capture_url,
        note: cleanNote,
        motif_refus: motifRefus,
        statut: row.statut,
        created_at: row.created_at,
      };
    });
  }

  const db = readDemoDb();
  return db.orders.filter((o) => o.telephone === tel);
}

export function getAllDemoOrders(): OrderRecord[] {
  const db = readDemoDb();
  return [...db.orders].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function updateDemoOrderStatus(
  orderId: string,
  newStatus: OrderRecord["statut"],
  motifRefus?: string | null
): { order: OrderRecord; previousStatus: OrderRecord["statut"] } | null {
  const db = readDemoDb();
  const idx = db.orders.findIndex((o) => o.id === orderId);
  if (idx === -1) return null;

  const current = db.orders[idx];
  const previousStatus = current.statut;

  const wasCounted = previousStatus === "validee" || previousStatus === "livree";
  const isNowCounted = newStatus === "validee" || newStatus === "livree";

  current.statut = newStatus;
  if (newStatus === "refusee") {
    current.motif_refus = (motifRefus || "").trim() || current.motif_refus || null;
  } else {
    current.motif_refus = null;
  }

  if (previousStatus !== newStatus) {
    if (!wasCounted && isNowCounted) {
      const prof = db.profiles[current.telephone];
      if (prof) {
        prof.nb_commandes_validees = Number(prof.nb_commandes_validees || 0) + 1;
        prof.updated_at = new Date().toISOString();
      }
    } else if (wasCounted && !isNowCounted) {
      const prof = db.profiles[current.telephone];
      if (prof) {
        prof.nb_commandes_validees = Math.max(0, Number(prof.nb_commandes_validees || 0) - 1);
        prof.updated_at = new Date().toISOString();
      }
    }
  }

  writeDemoDb(db);
  return { order: current, previousStatus };
}

export function deleteDemoOrder(orderId: string): OrderRecord | null {
  const db = readDemoDb();
  const idx = db.orders.findIndex((o) => o.id === orderId);
  if (idx === -1) return null;

  const [removed] = db.orders.splice(idx, 1);
  if (removed.statut === "validee" || removed.statut === "livree") {
    const prof = db.profiles[removed.telephone];
    if (prof) {
      prof.nb_commandes_validees = Math.max(0, Number(prof.nb_commandes_validees || 0) - 1);
      prof.updated_at = new Date().toISOString();
    }
  }
  writeDemoDb(db);
  return removed;
}

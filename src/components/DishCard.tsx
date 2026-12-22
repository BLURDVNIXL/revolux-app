"use client";

import Image from "next/image";
import { Minus, Plus } from "lucide-react";
import type { MenuItem } from "@/lib/types";

interface DishCardProps {
  item: MenuItem;
  index: number;
  quantity: number;
  onAdd: (item: MenuItem) => void;
  onDecrement: (id: string) => void;
}

export function formatFcfa(amount: number): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} F`;
}

export function DishCard({
  item,
  index,
  quantity,
  onAdd,
  onDecrement,
}: DishCardProps) {
  const tiltClass = index % 2 === 0 ? "polaroid-tilt-even" : "polaroid-tilt-odd";
  const showVariant = item.variante && item.variante !== "Standard";

  return (
    <article
      className={`dish-card card-polaroid ${tiltClass} relative flex flex-col rounded-xl p-2.5 pt-3.5`}
    >
      {/* Scotch papier en haut du Polaroid */}
      <Image
        src="/brand/scotch-papier.svg"
        alt=""
        width={68}
        height={21}
        aria-hidden="true"
        className="pointer-events-none absolute -top-2.5 left-1/2 z-10 h-[20px] w-[66px] -translate-x-1/2 select-none opacity-95"
      />

      {/* Cadre photo Polaroid */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#1C1917]/10 bg-[#EDE4D2]">
        <Image
          src={item.image_url}
          alt={`${item.plat} — ${item.restaurant}`}
          fill
          sizes="(max-width: 480px) 46vw, 210px"
          className="object-cover"
        />
        {item.is_star && (
          <span className="font-hand absolute bottom-1.5 left-1.5 rounded-full border border-[#1C1917]/20 bg-[#EAB308] px-2 py-0.5 text-[14px] font-bold leading-none text-[#1C1917] shadow-sm">
            top campus
          </span>
        )}
      </div>

      {/* Infos plat */}
      <div className="mt-2.5 flex flex-1 flex-col">
        <div className="flex items-start justify-between gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#1C1917]/55">
            {item.restaurant}
          </span>
          {showVariant && (
            <span className="shrink-0 rounded-full border border-[#1C1917]/15 bg-[#F7F3EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#1C1917]/80">
              {item.variante}
            </span>
          )}
        </div>

        <h3 className="mt-0.5 line-clamp-2 text-[14px] font-bold leading-snug text-[#1C1917]">
          {item.plat}
        </h3>

        {item.description && (
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#57534E]">
            {item.description}
          </p>
        )}

        {/* Prix client + CTA */}
        <div className="mt-auto flex items-center justify-between gap-1 pt-2.5">
          <span className="tabular-nums text-[15px] font-bold text-[#1C1917]">
            {formatFcfa(item.prix_client_fcfa)}
          </span>

          {quantity === 0 ? (
            <button
              type="button"
              onClick={() => onAdd(item)}
              aria-label={`Ajouter ${item.plat} au panier`}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#1C1917] bg-[#D94826] text-[#FFFDF9] transition-colors hover:bg-[#BE3B1D] active:scale-90 cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
            </button>
          ) : (
            <div className="flex items-center gap-1 rounded-full border border-[#1C1917] bg-[#F7F3EB] p-0.5">
              <button
                type="button"
                onClick={() => onDecrement(item.id)}
                aria-label={`Retirer un ${item.plat}`}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFFDF9] text-[#1C1917] transition-colors hover:bg-[#EDE4D2] cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5 stroke-[2.5]" />
              </button>
              <span className="tabular-nums min-w-[16px] text-center text-[12px] font-bold text-[#1C1917]">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => onAdd(item)}
                aria-label={`Ajouter un autre ${item.plat}`}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#D94826] text-[#FFFDF9] transition-colors hover:bg-[#BE3B1D] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

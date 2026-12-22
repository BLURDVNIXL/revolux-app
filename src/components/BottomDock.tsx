"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

interface BottomDockProps {
  activeTab: "accueil" | "profil";
  cartCount: number;
  profileAlert?: boolean;
  onSelectTab: (tab: "accueil" | "profil") => void;
  onOpenCart: () => void;
}

export function BottomDock({
  activeTab,
  cartCount,
  profileAlert = false,
  onSelectTab,
  onOpenCart,
}: BottomDockProps) {
  const dockRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const prevCountRef = useRef(cartCount);

  useGSAP(
    () => {
      if (cartCount > prevCountRef.current && fabRef.current) {
        gsap.fromTo(
          fabRef.current,
          { scale: 1 },
          { scale: 1.14, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out" }
        );
        if (badgeRef.current) {
          gsap.fromTo(
            badgeRef.current,
            { scale: 0.7 },
            { scale: 1, duration: 0.28, ease: "back.out(2.2)" }
          );
        }
      }
      prevCountRef.current = cartCount;
    },
    { scope: dockRef, dependencies: [cartCount] }
  );

  return (
    <div
      ref={dockRef}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-3"
    >
      <div className="pointer-events-auto relative h-[86px] w-full max-w-[436px]">
        {/* Fond flottant avec encoche centrale en U courbée (fidèle au croquis) */}
        <svg
          viewBox="0 0 390 76"
          fill="none"
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[76px] w-full drop-shadow-[0_12px_22px_rgba(28,25,23,0.18)]"
          preserveAspectRatio="none"
        >
          <path
            d="M 22 6
               H 130
               C 148 6, 154 14, 160 28
               C 167 45, 178 55, 195 55
               C 212 55, 223 45, 230 28
               C 236 14, 242 6, 260 6
               H 368
               C 378 6, 386 14, 386 24
               V 54
               C 386 64, 378 72, 368 72
               H 22
               C 12 72, 4 64, 4 54
               V 24
               C 4 14, 12 6, 22 6 Z"
            fill="#FFFDF9"
            stroke="#1C1917"
            strokeOpacity="0.16"
            strokeWidth="1.25"
          />
        </svg>

        {/* Bouton Gauche : Accueil */}
        <button
          type="button"
          onClick={() => onSelectTab("accueil")}
          aria-current={activeTab === "accueil" ? "page" : undefined}
          className={`absolute bottom-[8px] left-[22px] flex h-[54px] w-[96px] flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors cursor-pointer ${
            activeTab === "accueil"
              ? "text-[#D94826]"
              : "text-[#1C1917]/65 hover:text-[#1C1917]"
          }`}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3.5 11.2 L12 3.8 L20.5 11.2" />
            <path d="M6.2 9.5 V19.5 C6.2 20 6.6 20.4 7.1 20.4 H16.9 C17.4 20.4 17.8 20 17.8 19.5 V9.5" />
            <path d="M10.2 20.4 V14.8 H13.8 V20.4" />
          </svg>
          <span className="text-[11px] font-semibold tracking-tight">Accueil</span>
        </button>

        {/* FAB Centre niché dans l'encoche : Panier */}
        <button
          ref={fabRef}
          type="button"
          onClick={onOpenCart}
          aria-label={`Ouvrir le panier (${cartCount} article${cartCount > 1 ? "s" : ""})`}
          className="absolute left-1/2 top-0 flex h-[62px] w-[62px] -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#1C1917] bg-[#D94826] text-[#FFFDF9] shadow-[0_8px_18px_-6px_rgba(217,72,38,0.65)] transition-colors hover:bg-[#BE3B1D] active:scale-95 cursor-pointer"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 8.5 H18 L19 19.2 C19.1 20.1 18.4 20.8 17.5 20.8 H6.5 C5.6 20.8 4.9 20.1 5 19.2 L6 8.5 Z" />
            <path d="M8.8 8.5 V6.6 C8.8 4.8 10.2 3.4 12 3.4 C13.8 3.4 15.2 4.8 15.2 6.6 V8.5" />
          </svg>

          {cartCount > 0 && (
            <span
              ref={badgeRef}
              className="tabular-nums absolute -right-1 -top-1 flex h-[24px] min-w-[24px] items-center justify-center rounded-full border-2 border-[#1C1917] bg-[#EAB308] px-1 text-[11px] font-bold text-[#1C1917]"
            >
              {cartCount}
            </span>
          )}
        </button>

        {/* Bouton Droite : Profil */}
        <button
          type="button"
          onClick={() => onSelectTab("profil")}
          aria-current={activeTab === "profil" ? "page" : undefined}
          className={`absolute bottom-[8px] right-[22px] flex h-[54px] w-[96px] flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors cursor-pointer ${
            activeTab === "profil"
              ? "text-[#D94826]"
              : "text-[#1C1917]/65 hover:text-[#1C1917]"
          }`}
        >
          <span className="relative">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="8.2" r="3.8" />
              <path d="M5 19.8 C5 15.9 8.1 13.8 12 13.8 C15.9 13.8 19 15.9 19 19.8" />
            </svg>
            {profileAlert && (
              <span
                aria-label="Notification importante"
                className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#FFFDF9] bg-[#D94826]"
              />
            )}
          </span>
          <span className="text-[11px] font-semibold tracking-tight">Profil</span>
        </button>
      </div>
    </div>
  );
}

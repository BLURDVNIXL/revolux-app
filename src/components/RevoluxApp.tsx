"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { AlertCircle, CheckCircle2, MapPin, Sparkles, X } from "lucide-react";
import {
  DEFAULT_WAVE_URL,
  type MenuItem,
  type OrderRecord,
  type RestaurantInfo,
  type UserProfile,
} from "@/lib/types";
import { BottomDock } from "./BottomDock";
import { CartDrawer } from "./CartDrawer";
import { DishCard } from "./DishCard";
import { OnboardingModal } from "./OnboardingModal";
import { ProfileView } from "./ProfileView";
import { SplashIntro } from "./SplashIntro";

gsap.registerPlugin(useGSAP);

const PROFILE_STORAGE_KEY = "rvx_profile_v0";
const CART_STORAGE_KEY = "rvx_cart_v0";

const MENU_PRELOAD_IMAGES = [
  "/images/menu/shawarma.jpg",
  "/images/menu/burger.jpg",
  "/images/menu/pizza.jpg",
  "/images/menu/poulet.jpg",
  "/images/menu/club-manakish.jpg",
  "/images/menu/grillades-plats.jpg",
  "/images/menu/desserts-glaces.jpg",
  "/images/menu/boissons-jus.jpg",
];

function normalizeCategoryGroup(cat: string): string {
  if (cat === "Boissons Fraîches" || cat === "Boissons Froides" || cat === "Jus & Cocktails" || cat === "Cocktails" || cat === "Boissons Chaudes") {
    return "Boissons";
  }
  return cat;
}

export function RevoluxApp() {
  const appRef = useRef<HTMLDivElement>(null);
  const [splashDone, setSplashDone] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [activeTab, setActiveTab] = useState<"accueil" | "profil">("accueil");
  const [cartOpen, setCartOpen] = useState(false);

  const [restaurants, setRestaurants] = useState<RestaurantInfo[]>([]);
  const [waveUrl, setWaveUrl] = useState(DEFAULT_WAVE_URL);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [imagesReady, setImagesReady] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedResto, setSelectedResto] = useState<"all" | "sucre-sale" | "epi-dor">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("Stars campus");
  const [ordersRefreshToken, setOrdersRefreshToken] = useState(0);
  const [latestOrder, setLatestOrder] = useState<OrderRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(24);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2200);
  }, []);

  // Chargement initial du menu côté API
  useEffect(() => {
    let active = true;
    fetch("/api/menu")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.items)) setMenuItems(data.items);
        if (Array.isArray(data.restaurants)) setRestaurants(data.restaurants);
        if (typeof data.wave_url === "string") setWaveUrl(data.wave_url);
      })
      .catch(() => {
        if (active) setMenuError("Impossible de charger la carte pour le moment.");
      })
      .finally(() => {
        if (active) setMenuLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Préchargement des 8 visuels culinaires en parallèle de la splash intro
  useEffect(() => {
    let settled = 0;
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        setImagesReady(true);
      }
    };
    const fallback = window.setTimeout(finish, 3500);
    MENU_PRELOAD_IMAGES.forEach((src) => {
      const img = new window.Image();
      const onDone = () => {
        settled += 1;
        if (settled >= MENU_PRELOAD_IMAGES.length) {
          window.clearTimeout(fallback);
          finish();
        }
      };
      img.onload = onDone;
      img.onerror = onDone;
      img.src = src;
    });
    return () => window.clearTimeout(fallback);
  }, []);

  // Lecture localStorage (profil & panier)
  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile) as UserProfile;
        setProfile(parsed);
        // Rafraîchit en silence le statut VIP / commandes validées depuis le serveur sans écraser les champs locaux saisis
        if (parsed.telephone) {
          fetch(`/api/profile?telephone=${encodeURIComponent(parsed.telephone)}`)
            .then((r) => r.json())
            .then((d) => {
              if (d.profile) {
                const merged: UserProfile = {
                  ...parsed,
                  ...d.profile,
                  nom_prenom: d.profile.nom_prenom || parsed.nom_prenom || "",
                  chambre: d.profile.chambre || parsed.chambre || "",
                  site: d.profile.site || parsed.site || "INP Sud",
                };
                setProfile(merged);
                localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(merged));
              }
            })
            .catch(() => {});
        }
      }
      const savedCart = localStorage.getItem(CART_STORAGE_KEY);
      if (savedCart) {
        setCart(JSON.parse(savedCart) as Record<string, number>);
      }
    } catch {
      // Ignore les erreurs localStorage
    }
  }, []);

  // Charge la dernière commande pour alerter immédiatement le client (refus / validation)
  useEffect(() => {
    if (!profile?.telephone) {
      setLatestOrder(null);
      return;
    }
    let active = true;
    fetch(`/api/orders/mine?telephone=${encodeURIComponent(profile.telephone)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (Array.isArray(d.orders) && d.orders.length > 0) {
          setLatestOrder(d.orders[0] as OrderRecord);
        } else {
          setLatestOrder(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile?.telephone, ordersRefreshToken]);

  // Persistance panier
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore
    }
  }, [cart]);

  // Ouverture automatique de l'onboarding juste après l'intro splash si aucun profil enregistré
  const handleSplashFinish = useCallback(() => {
    setSplashDone(true);
    try {
      if (!localStorage.getItem(PROFILE_STORAGE_KEY)) {
        setShowOnboarding(true);
      }
    } catch {
      setShowOnboarding(true);
    }
  }, []);

  const handleSaveProfile = useCallback(
    (saved: UserProfile) => {
      setProfile(saved);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(saved));
      } catch {
        // Ignore
      }
      setShowOnboarding(false);
    },
    []
  );

  const handleAdd = useCallback(
    (item: MenuItem) => {
      setCart((prev) => ({ ...prev, [item.id]: (prev[item.id] || 0) + 1 }));
      showToast(`${item.plat} ajouté`);
    },
    [showToast]
  );

  const handleDecrement = useCallback((id: string) => {
    setCart((prev) => {
      const next = (prev[id] || 0) - 1;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  }, []);

  const handleRemove = useCallback((id: string) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }, []);

  const handleOrderSuccess = useCallback(
    (_order: OrderRecord, updatedProfile: UserProfile) => {
      setCart({});
      handleSaveProfile(updatedProfile);
      setOrdersRefreshToken((t) => t + 1);
    },
    [handleSaveProfile]
  );

  const totalCartCount = useMemo(
    () => Object.values(cart).reduce((sum, q) => sum + q, 0),
    [cart]
  );

  const categories = useMemo(() => {
    const scoped =
      selectedResto === "all"
        ? menuItems
        : menuItems.filter((m) => m.restaurant_id === selectedResto);
    const set = new Set<string>();
    scoped.forEach((m) => set.add(normalizeCategoryGroup(m.categorie)));
    const preferredOrder = [
      "Sandwichs",
      "Burgers",
      "Pizzas",
      "Poulets",
      "Clubs Sandwichs",
      "Manakishs",
      "Manaïches",
      "Plats",
      "Viandes",
      "Poissons & Crustacés",
      "Pâtes",
      "Plats de Chawarma",
      "Spécialités Libanaises",
      "Entrées",
      "Petit Déjeuner",
      "Desserts & Glaces",
      "Boissons",
    ];
    const sorted = Array.from(set).sort((a, b) => {
      const ia = preferredOrder.indexOf(a);
      const ib = preferredOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b, "fr");
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return ["Stars campus", "Tout", ...sorted];
  }, [menuItems, selectedResto]);

  useEffect(() => {
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory("Stars campus");
    }
    setVisibleCount(24);
  }, [selectedResto, categories, selectedCategory]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedResto !== "all" && item.restaurant_id !== selectedResto) return false;
      if (q) {
        const hay = `${item.plat} ${item.description} ${item.categorie} ${item.restaurant} ${item.variante}`.toLowerCase();
        return hay.includes(q);
      }
      if (selectedCategory === "Stars campus") return item.is_star;
      if (selectedCategory === "Tout") return true;
      return normalizeCategoryGroup(item.categorie) === selectedCategory;
    });
  }, [menuItems, selectedResto, selectedCategory, searchQuery]);

  // Animation douce à l'entrée du catalogue ou changement de filtre
  useGSAP(
    () => {
      if (!splashDone || activeTab !== "accueil" || menuLoading || !appRef.current) return;
      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) return;
      gsap.from(".dish-card", {
        y: 14,
        opacity: 0,
        duration: 0.3,
        stagger: 0.03,
        ease: "power2.out",
        clearProps: "opacity,transform",
      });
    },
    {
      scope: appRef,
      dependencies: [splashDone, activeTab, selectedResto, selectedCategory, menuLoading],
      revertOnUpdate: true,
    }
  );

  const displayedItems = filteredItems.slice(0, visibleCount);
  const nonInpSud = Boolean(profile && profile.site !== "INP Sud");

  return (
    <div ref={appRef} className="min-h-screen w-full bg-[#EBE4D6]">
      <SplashIntro isReady={!menuLoading && imagesReady} onFinish={handleSplashFinish} />

      {showOnboarding && splashDone && (
        <OnboardingModal initialProfile={profile} onComplete={handleSaveProfile} />
      )}

      {/* Coque mobile centrée sur bureau avec touche carnet Braise */}
      <div className="paper-surface relative mx-auto min-h-screen w-full max-w-[460px] border-x border-[#1C1917]/10 shadow-[0_0_60px_rgba(28,25,23,0.12)]">
        {/* En-tête compact */}
        <header className="sticky top-0 z-20 border-b border-[#1C1917]/10 bg-[#F7F3EB]/92 px-4 pb-3 pt-3 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("accueil")}
              aria-label="Revolux Accueil"
              className="flex items-center cursor-pointer"
            >
              <Image
                src="/brand/revolux-logo-principal.svg"
                alt="Revolux"
                width={136}
                height={29}
                priority
                className="h-[28px] w-auto"
              />
            </button>

            <span className="inline-flex max-w-[190px] items-center gap-1 truncate rounded-full border border-[#1C1917]/14 bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-medium text-[#57534E]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#D94826]" />
              <span className="truncate">
                {profile
                  ? profile.chambre
                    ? `${profile.site} · ${profile.chambre}`
                    : profile.site
                  : "Campus INP-HB"}
              </span>
            </span>
          </div>
        </header>

        {/* Contenu principal */}
        <main className="px-4 pb-[118px] pt-3.5">
          {activeTab === "accueil" ? (
            <>
              {/* Barre de recherche pilule (fidèle au croquis de Daniel) */}
              <div className="relative">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(24);
                  }}
                  placeholder="Rechercher un plat, un resto..."
                  aria-label="Rechercher un plat ou un restaurant"
                  className="w-full rounded-full border-[1.75px] border-[#1C1917] bg-[#FFFDF9] py-3 pl-5 pr-12 text-[14px] text-[#1C1917] shadow-[0_3px_0_rgba(28,25,23,0.08)] placeholder:text-[#57534E]/75 focus:border-[#D94826] focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Effacer la recherche"
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#1C1917]/70 hover:text-[#D94826] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  /* Loupe dessinée à la main (clin d'œil exact au croquis) */
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 28 28"
                    fill="none"
                    className="pointer-events-none absolute right-4 top-1/2 h-[22px] w-[22px] -translate-y-1/2 text-[#1C1917]"
                  >
                    <ellipse
                      cx="12"
                      cy="12"
                      rx="7.2"
                      ry="6.6"
                      transform="rotate(-10 12 12)"
                      stroke="currentColor"
                      strokeWidth="2.1"
                    />
                    <path
                      d="M17.2 16.8 L24 22.8"
                      stroke="#D94826"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </div>

              {/* Alerte importante sur la dernière commande (refus ou validation) */}
              {latestOrder?.statut === "refusee" && (
                <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#D94826]/45 bg-[#D94826]/12 px-3.5 py-2.5 text-[12px] text-[#9F2C14]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D94826]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">
                      Commande {latestOrder.reference} refusée
                    </p>
                    <p className="mt-0.5 leading-snug">
                      Motif : {latestOrder.motif_refus || "Paiement Wave non vérifié"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("profil")}
                    className="shrink-0 rounded-full border border-[#1C1917] bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-bold text-[#1C1917] cursor-pointer"
                  >
                    Voir
                  </button>
                </div>
              )}

              {latestOrder?.statut === "validee" && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#15803D]/35 bg-[#15803D]/10 px-3.5 py-2 text-[12px] text-[#14532D]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span>
                    <strong>Paiement validé</strong> ({latestOrder.reference}) — livraison ce week-end&nbsp;!
                  </span>
                </div>
              )}

              {/* Bandeau doux si hors INP Sud */}
              {nonInpSud && profile && (
                <div className="mt-3 rounded-xl border border-[#EAB308]/70 bg-[#EAB308]/18 px-3.5 py-2.5 text-[12px] leading-snug text-[#1C1917]">
                  <strong>Bientôt ouvert sur {profile.site}</strong> — on démarre les premières tournées sur <strong>INP Sud</strong>. Parcours la carte, ton numéro est noté en priorité&nbsp;!
                </div>
              )}

              {/* Bandeau discret 1re livraison offerte pour les 47 fondateurs */}
              {profile?.first_delivery_free && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#1C1917]/15 bg-[#FFFDF9] px-3.5 py-2 text-[12px] text-[#1C1917]">
                  <Sparkles className="h-4 w-4 shrink-0 text-[#D94826]" />
                  <span>
                    <strong>1re livraison offerte</strong> — statut fondateur activé sur ton compte.
                  </span>
                </div>
              )}

              {/* Filtres restaurants */}
              <div className="no-scrollbar mt-3.5 flex gap-2 overflow-x-auto pb-0.5">
                {[
                  { id: "all" as const, label: "Tous les restos" },
                  ...restaurants.map((r) => ({ id: r.id, label: r.nom })),
                ].map((opt) => {
                  const active = selectedResto === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedResto(opt.id)}
                      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[12px] font-bold transition-all cursor-pointer ${
                        active
                          ? "border-[#1C1917] bg-[#1C1917] text-[#FFFDF9]"
                          : "border-[#1C1917]/18 bg-[#FFFDF9] text-[#1C1917] hover:border-[#1C1917]/40"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Filtres catégories */}
              <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => {
                  const active = selectedCategory === cat && !searchQuery.trim();
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setSelectedCategory(cat);
                      }}
                      className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? "border-[#D94826] bg-[#D94826] text-[#FFFDF9]"
                          : "border-[#1C1917]/14 bg-[#F7F3EB] text-[#1C1917]/80 hover:border-[#1C1917]/35"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              {/* Titre section + surligneur moutarde */}
              <div className="mt-4 flex items-end justify-between gap-2">
                <div className="relative inline-block">
                  <Image
                    src="/brand/surlignage-moutarde.svg"
                    alt=""
                    width={180}
                    height={28}
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-1 -left-1 h-[18px] w-[106%] max-w-none object-fill opacity-85"
                  />
                  <h2 className="font-display relative text-[21px] leading-none text-[#1C1917]">
                    {searchQuery.trim()
                      ? `Résultats`
                      : selectedCategory === "Stars campus"
                      ? "Stars du campus"
                      : selectedCategory === "Tout"
                      ? "Toute la carte"
                      : selectedCategory}
                  </h2>
                </div>
                <span className="font-hand text-[17px] font-bold leading-none text-[#D94826]">
                  {filteredItems.length} plat{filteredItems.length > 1 ? "s" : ""}
                </span>
              </div>

              {/* Grille Polaroids */}
              {menuLoading ? (
                <div className="mt-4 grid grid-cols-2 gap-3.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="card-paper h-[240px] animate-pulse rounded-xl bg-[#EDE4D2]/50"
                    />
                  ))}
                </div>
              ) : menuError ? (
                <div className="card-paper mt-4 rounded-2xl p-5 text-center text-[13px] text-[#9F2C14]">
                  {menuError}
                </div>
              ) : displayedItems.length === 0 ? (
                <div className="card-paper mt-4 rounded-2xl p-6 text-center">
                  <p className="text-[14px] font-bold text-[#1C1917]">
                    Aucun plat trouvé pour «&nbsp;{searchQuery}&nbsp;»
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("Tout");
                    }}
                    className="mt-3 rounded-full border border-[#1C1917] bg-[#EAB308] px-4 py-1.5 text-[12px] font-bold text-[#1C1917] cursor-pointer"
                  >
                    Tout afficher
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5">
                    {displayedItems.map((item, idx) => (
                      <DishCard
                        key={item.id}
                        item={item}
                        index={idx}
                        quantity={cart[item.id] || 0}
                        onAdd={handleAdd}
                        onDecrement={handleDecrement}
                      />
                    ))}
                  </div>

                  {filteredItems.length > visibleCount && (
                    <div className="mt-6 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + 24)}
                        className="rounded-full border-2 border-[#1C1917] bg-[#FFFDF9] px-5 py-2.5 text-[13px] font-bold text-[#1C1917] shadow-[0_2px_0_#1C1917] hover:bg-[#EDE4D2] cursor-pointer"
                      >
                        Voir plus de plats ({filteredItems.length - visibleCount} restants)
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Petit pied de page authentique */}
              <footer className="mt-8 border-t border-dashed border-[#1C1917]/20 pt-4 text-center">
                <p className="font-hand text-[20px] font-bold text-[#D94826]">
                  Des adresses de Yakro, livrées en chambre
                </p>
                <p className="mt-0.5 text-[11px] text-[#57534E]">
                  Data Corporation · INP-HB · Livraison groupée 500 F le week-end
                </p>
              </footer>
            </>
          ) : (
            <ProfileView
              profile={profile}
              onSaveProfile={handleSaveProfile}
              refreshToken={ordersRefreshToken}
            />
          )}
        </main>

        {/* Toast discret ajout panier */}
        {toast && (
          <div className="pointer-events-none fixed inset-x-0 bottom-[96px] z-30 flex justify-center px-4">
            <div className="rounded-full border border-[#1C1917] bg-[#1C1917] px-4 py-1.5 text-[12px] font-semibold text-[#FFFDF9] shadow-lg">
              {toast}
            </div>
          </div>
        )}

        <BottomDock
          activeTab={activeTab}
          cartCount={totalCartCount}
          profileAlert={latestOrder?.statut === "refusee"}
          onSelectTab={(tab) => setActiveTab(tab)}
          onOpenCart={() => setCartOpen(true)}
        />
      </div>

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        menuItems={menuItems}
        profile={profile}
        waveUrl={waveUrl}
        onAdd={handleAdd}
        onDecrement={handleDecrement}
        onRemove={handleRemove}
        onOrderSuccess={handleOrderSuccess}
        onNeedProfile={() => {
          setCartOpen(false);
          setShowOnboarding(true);
        }}
        onOpenProfile={() => setActiveTab("profil")}
      />
    </div>
  );
}

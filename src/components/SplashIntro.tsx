"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

interface SplashIntroProps {
  isReady: boolean;
  onFinish: () => void;
}

const STORAGE_KEY = "rvx_splash_seen";
const MIN_VIDEO_TIME_S = 2.9;

export function SplashIntro({ isReady, onFinish }: SplashIntroProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [closing, setClosing] = useState(false);
  const [shouldRender, setShouldRender] = useState(false);
  const [waitingData, setWaitingData] = useState(false);

  const finishedRef = useRef(false);
  const videoGatePassedRef = useRef(false);
  const isReadyRef = useRef(isReady);
  const finishSplash = useRef(() => {});

  useEffect(() => {
    isReadyRef.current = isReady;
    if (isReady && videoGatePassedRef.current) {
      finishSplash.current();
    }
  }, [isReady]);

  useGSAP(
    (_, contextSafe) => {
      if (!contextSafe) return;
      const safeExit = contextSafe(() => {
        if (finishedRef.current) return;
        finishedRef.current = true;
        try {
          sessionStorage.setItem(STORAGE_KEY, "1");
        } catch {
          // Ignore les erreurs de stockage privé
        }
        setClosing(true);

        const prefersReduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        if (!containerRef.current || prefersReduced) {
          setShouldRender(false);
          onFinish();
          return;
        }

        gsap.to(containerRef.current, {
          opacity: 0,
          scale: 1.02,
          duration: 0.42,
          ease: "power2.inOut",
          onComplete: () => {
            setShouldRender(false);
            onFinish();
          },
        });
      });

      finishSplash.current = safeExit;
    },
    { scope: containerRef }
  );

  useEffect(() => {
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === "1") {
        onFinish();
        return;
      }
    } catch {
      // Continue avec la vidéo si sessionStorage est bloqué
    }

    setShouldRender(true);

    // Filet de sécurité : évite de bloquer l'utilisateur si un réseau coupe ou un codec échoue
    const safetyTimer = window.setTimeout(() => {
      finishSplash.current();
    }, 9000);

    return () => window.clearTimeout(safetyTimer);
  }, [onFinish]);

  useEffect(() => {
    if (!shouldRender || !videoRef.current) return;
    const video = videoRef.current;
    video.play().catch(() => {
      videoGatePassedRef.current = true;
      if (isReadyRef.current) {
        window.setTimeout(() => finishSplash.current(), 250);
      } else {
        setWaitingData(true);
      }
    });
  }, [shouldRender]);

  function handleTimeUpdate() {
    const video = videoRef.current;
    if (!video || videoGatePassedRef.current) return;
    if (video.currentTime >= MIN_VIDEO_TIME_S) {
      videoGatePassedRef.current = true;
      if (isReadyRef.current) {
        finishSplash.current();
      } else {
        setWaitingData(true);
      }
    }
  }

  function handleEnded() {
    videoGatePassedRef.current = true;
    if (isReadyRef.current) {
      finishSplash.current();
    } else {
      setWaitingData(true);
    }
  }

  function handleError() {
    videoGatePassedRef.current = true;
    if (isReadyRef.current) {
      finishSplash.current();
    } else {
      setWaitingData(true);
    }
  }

  if (!shouldRender) return null;

  return (
    <div
      ref={containerRef}
      aria-label="Introduction Revolux"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#EFECD9] px-0 sm:px-6 ${
        closing ? "pointer-events-none" : ""
      }`}
    >
      <video
        ref={videoRef}
        src="/intro-splash.mp4"
        autoPlay
        muted
        playsInline
        preload="auto"
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        onError={handleError}
        className="h-auto w-full max-w-[780px] object-contain"
      />
      {waitingData && (
        <p className="mt-4 animate-pulse text-[13px] font-semibold tracking-wide text-[#1C1917]/65">
          Chargement de la carte…
        </p>
      )}
    </div>
  );
}

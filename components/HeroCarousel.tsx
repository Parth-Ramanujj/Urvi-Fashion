"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import ProductArt from "./ProductArt";
import type { Banner } from "@/lib/types";

/** Light backgrounds get dark text (and vice versa) so any admin-picked colour stays readable. */
const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.62;
};

/** Garment cutouts (/products/<name>.webp) sit whole on the backdrop; lifestyle photos (banner-*, uploads) fill and fade in. */
const isCutout = (src?: string) => !!src?.startsWith("/products/") && !src.startsWith("/products/banner-");

export default function HeroCarousel({ banners }: { banners: Banner[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef<number | null>(null);
  const n = banners.length;
  useEffect(() => {
    if (paused || n < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [paused, n]);
  if (!n) return null;
  const go = (d: number) => setI((x) => (x + d + n) % n);

  return (
    <section aria-roledescription="carousel" aria-label="Featured collections" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="relative overflow-hidden rounded-2xl"
        onTouchStart={(e) => { touch.current = e.touches[0].clientX; setPaused(true); }}
        onTouchEnd={(e) => { if (touch.current !== null) { const dx = e.changedTouches[0].clientX - touch.current; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); } touch.current = null; setPaused(false); }}>
        <div className="flex transition-transform duration-700 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ transform: `translateX(-${i * 100}%)` }}>
          {banners.map((b, k) => {
            const on = k === i;
            const light = isLight(b.from);
            return (
              <Link key={b.id} href={b.href} tabIndex={on ? 0 : -1} aria-hidden={!on} aria-label={`${b.eyebrow}: ${b.title.replace("\n", " ")}`}
                className={`relative block h-[300px] w-full shrink-0 overflow-hidden sm:h-[380px] md:h-[520px] ${light ? "text-zinc-900" : "text-white"}`}
                style={{ background: b.image && !b.fullImage ? b.from : `linear-gradient(115deg, ${b.from} 40%, ${b.to})` }}>
                {b.fullImage && b.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.image} alt={b.title || b.eyebrow || "Banner"} className="h-full w-full object-cover" />
                ) : (
                  <>
                    <div className="absolute inset-y-0 right-0 w-[50%] md:w-[48%]">
                      <div className={`h-full w-full ${on ? "animate-fade-in" : ""} ${isCutout(b.image) ? "" : "[mask-image:linear-gradient(to_right,transparent,black_28%)]"}`}>
                        {b.image
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={b.image} alt="" className={`h-full w-full ${isCutout(b.image) ? "object-contain object-bottom md:object-center" : "object-cover object-top"}`} />
                          : <ProductArt kind={b.art.kind} hex={b.art.hex} className="h-full w-full" />}
                      </div>
                    </div>
                    <div className="relative z-10 flex h-full w-[58%] flex-col justify-center px-5 sm:px-10 md:w-[55%] md:px-16">
                      <span className={`text-[10px] font-semibold uppercase tracking-[0.2em] md:text-xs ${light ? "text-zinc-500" : "text-white/70"} ${on ? "animate-slide-up" : ""}`}>{b.eyebrow}</span>
                      <h2 className={`mt-2 whitespace-pre-line font-display text-[26px] font-semibold leading-[1.05] tracking-tight sm:text-5xl md:mt-4 md:text-[64px] ${on ? "animate-slide-up [animation-delay:80ms]" : ""}`}>{b.title}</h2>
                      {b.subtitle && <p className={`mt-4 hidden max-w-md text-base leading-relaxed md:block ${light ? "text-zinc-600" : "text-white/80"} ${on ? "animate-slide-up [animation-delay:160ms]" : ""}`}>{b.subtitle}</p>}
                      {b.badge && <p className={`mt-3 text-sm font-semibold md:mt-5 md:text-lg ${light ? "text-brand-600" : "text-amber-300"} ${on ? "animate-slide-up [animation-delay:200ms]" : ""}`}>{b.badge}</p>}
                      <span className={`mt-4 inline-flex w-fit items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold md:mt-8 md:px-6 md:py-3 md:text-sm ${light ? "bg-zinc-900 text-white" : "bg-white text-zinc-900"} ${on ? "animate-slide-up [animation-delay:260ms]" : ""}`}>
                        {b.cta}<ArrowRight className="size-3.5 md:size-4" />
                      </span>
                    </div>
                  </>
                )}
              </Link>
            );
          })}
        </div>
        {n > 1 && (
          <div className="absolute bottom-5 right-5 z-10 hidden gap-2 md:flex">
            <button onClick={() => go(-1)} className="grid size-10 place-items-center rounded-full bg-white/80 text-zinc-900 shadow-sm backdrop-blur transition hover:bg-white" aria-label="Previous slide"><ChevronLeft className="size-5" /></button>
            <button onClick={() => go(1)} className="grid size-10 place-items-center rounded-full bg-white/80 text-zinc-900 shadow-sm backdrop-blur transition hover:bg-white" aria-label="Next slide"><ChevronRight className="size-5" /></button>
          </div>
        )}
        {n > 1 && (
          <div className="absolute bottom-4 left-5 z-10 flex gap-1.5 sm:left-10 md:bottom-6 md:left-16">
            {banners.map((b, k) => <button key={b.id} onClick={() => setI(k)} aria-label={`Slide ${k + 1}`} aria-current={k === i} className={`h-1 rounded-full transition-all ${k === i ? "w-8 bg-zinc-900/80" : "w-4 bg-zinc-900/20"}`} />)}
          </div>
        )}
      </div>
    </section>
  );
}

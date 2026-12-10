import { memo, useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  radius: number;
  depth: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinkleOffset: number;
  isAccent: boolean;
  driftX: number;
  driftY: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
}

interface GalaxyPalette {
  starPrimary: string;
  starSecondary: string;
  constellation: string;
}

function readGalaxyPalette(): GalaxyPalette {
  const styles = window.getComputedStyle(document.documentElement);
  return {
    starPrimary:
      styles.getPropertyValue('--galaxy-star-primary').trim() || 'rgb(148 163 184 / 0.8)',
    starSecondary:
      styles.getPropertyValue('--galaxy-star-secondary').trim() || 'rgb(96 165 250 / 0.8)',
    constellation:
      styles.getPropertyValue('--galaxy-constellation').trim() || 'rgb(96 165 250 / 0.25)',
  };
}

function createStars(width: number, height: number, count: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const tier = i % 3;
    const depth = tier === 0 ? 0.28 : tier === 1 ? 0.6 : 1;
    stars.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius:
        tier === 0
          ? 0.9 + Math.random() * 0.5
          : tier === 1
            ? 1.2 + Math.random() * 0.7
            : 1.6 + Math.random() * 0.9,
      depth,
      baseAlpha: 0.4 + Math.random() * 0.6,
      twinkleSpeed: 0.8 + Math.random() * 1.4,
      twinkleOffset: Math.random() * Math.PI * 2,
      isAccent: i % 4 === 0,
      driftX: (Math.random() - 0.5) * 9 * depth,
      driftY: (Math.random() - 0.5) * 6 * depth,
    });
  }
  return stars;
}

/**
 * Latar belakang Galaxy Parallax interaktif (60fps GPU-friendly, tanpa blur-3xl berat).
 * Mendukung Light Mode & Dark Mode otomatis via token `--galaxy-*` dan `prefers-reduced-motion`.
 */
export const GalaxyParallaxBackground = memo(function GalaxyParallaxBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nebulaPrimaryRef = useRef<HTMLDivElement>(null);
  const nebulaSecondaryRef = useRef<HTMLDivElement>(null);
  const nebulaTertiaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;
    let palette = readGalaxyPalette();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let stars: Star[] = [];
    let shootingStar: ShootingStar | null = null;
    let nextShootAtSec = 4;

    const pointer = {
      targetX: 0,
      targetY: 0,
      currentX: 0,
      currentY: 0,
      clientX: -9999,
      clientY: -9999,
      active: false,
    };

    // Reusable buffer untuk konstelasi agar nol alokasi objek/array per frame
    const nearX = new Float32Array(32);
    const nearY = new Float32Array(32);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const starCount = Math.max(55, Math.min(85, Math.floor((width * height) / 18_000)));
      stars = createStars(width, height, starCount);
    };

    resize();

    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      pointer.targetX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      pointer.targetY = (e.clientY / Math.max(1, height) - 0.5) * 2;
      pointer.clientX = e.clientX;
      pointer.clientY = e.clientY;
      pointer.active = true;
    };

    const handlePointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
      pointer.active = false;
    };

    let rafId = 0;
    let lastTime = window.performance.now();
    let elapsedSec = 0;

    const drawFrame = (dtSec: number) => {
      elapsedSec += dtSec;

      // Exponential smoothing berbasis dt agar kecepatan identik di 60Hz maupun 144Hz
      const lerp = 1 - Math.exp(-dtSec * 5.5);
      const prevX = pointer.currentX;
      const prevY = pointer.currentY;
      pointer.currentX += (pointer.targetX - pointer.currentX) * lerp;
      pointer.currentY += (pointer.targetY - pointer.currentY) * lerp;

      if (
        !prefersReducedMotion &&
        (Math.abs(pointer.currentX - prevX) > 0.0002 || Math.abs(pointer.currentY - prevY) > 0.0002)
      ) {
        if (nebulaPrimaryRef.current) {
          nebulaPrimaryRef.current.style.transform = `translate3d(${(-pointer.currentX * 28).toFixed(1)}px, ${(-pointer.currentY * 22).toFixed(1)}px, 0)`;
        }
        if (nebulaSecondaryRef.current) {
          nebulaSecondaryRef.current.style.transform = `translate3d(${(pointer.currentX * 36).toFixed(1)}px, ${(pointer.currentY * 28).toFixed(1)}px, 0)`;
        }
        if (nebulaTertiaryRef.current) {
          nebulaTertiaryRef.current.style.transform = `translate3d(${(-pointer.currentX * 18).toFixed(1)}px, ${(pointer.currentY * 18).toFixed(1)}px, 0)`;
        }
      }

      ctx.clearRect(0, 0, width, height);

      let nearCount = 0;
      const maxConstellationDistSq = 135 * 135;

      // Gambar bintang tanpa ctx.save()/ctx.restore() berulang
      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];
        if (!star) continue;

        if (!prefersReducedMotion) {
          star.x += star.driftX * dtSec;
          star.y += star.driftY * dtSec;
          if (star.x < -16) star.x = width + 16;
          else if (star.x > width + 16) star.x = -16;
          if (star.y < -16) star.y = height + 16;
          else if (star.y > height + 16) star.y = -16;
        }

        const px = star.x - pointer.currentX * 32 * star.depth;
        const py = star.y - pointer.currentY * 26 * star.depth;

        const twinkle = prefersReducedMotion
          ? 0.85
          : 0.55 + 0.45 * Math.sin(elapsedSec * star.twinkleSpeed + star.twinkleOffset);
        const alpha = star.baseAlpha * twinkle;

        ctx.fillStyle = star.isAccent ? palette.starSecondary : palette.starPrimary;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(px, py, star.radius, 0, Math.PI * 2);
        ctx.fill();

        if (pointer.active && !prefersReducedMotion && nearCount < nearX.length) {
          const dx = px - pointer.clientX;
          const dy = py - pointer.clientY;
          if (dx * dx + dy * dy < maxConstellationDistSq) {
            nearX[nearCount] = px;
            nearY[nearCount] = py;
            nearCount += 1;
          }
        }
      }

      // Garis konstelasi interaktif ringan di sekitar kursor
      if (pointer.active && !prefersReducedMotion && nearCount > 0) {
        ctx.strokeStyle = palette.constellation;
        ctx.lineWidth = 0.85;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        for (let i = 0; i < nearCount; i++) {
          const ax = nearX[i] ?? 0;
          const ay = nearY[i] ?? 0;
          ctx.moveTo(ax, ay);
          ctx.lineTo(pointer.clientX, pointer.clientY);

          for (let j = i + 1; j < nearCount; j++) {
            const bx = nearX[j] ?? 0;
            const by = nearY[j] ?? 0;
            const dx = ax - bx;
            const dy = ay - by;
            if (dx * dx + dy * dy < 95 * 95) {
              ctx.moveTo(ax, ay);
              ctx.lineTo(bx, by);
            }
          }
        }
        ctx.stroke();
      }

      // Bintang jatuh berkala
      if (!prefersReducedMotion) {
        if (!shootingStar && elapsedSec >= nextShootAtSec) {
          shootingStar = {
            x: width * (0.15 + Math.random() * 0.65),
            y: height * (0.06 + Math.random() * 0.25),
            vx: 380 + Math.random() * 200,
            vy: 200 + Math.random() * 120,
            length: 85 + Math.random() * 40,
            life: 0,
            maxLife: 0.72,
          };
        }

        if (shootingStar) {
          shootingStar.x += shootingStar.vx * dtSec;
          shootingStar.y += shootingStar.vy * dtSec;
          shootingStar.life += dtSec;

          const progress = Math.min(1, shootingStar.life / shootingStar.maxLife);
          const fade = Math.sin(progress * Math.PI);
          const speed = Math.hypot(shootingStar.vx, shootingStar.vy) || 1;
          const tailX = shootingStar.x - (shootingStar.vx / speed) * shootingStar.length;
          const tailY = shootingStar.y - (shootingStar.vy / speed) * shootingStar.length;

          ctx.strokeStyle = palette.starSecondary;
          ctx.globalAlpha = fade * 0.7;
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(shootingStar.x, shootingStar.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          if (shootingStar.life >= shootingStar.maxLife) {
            shootingStar = null;
            nextShootAtSec = elapsedSec + 4.5 + Math.random() * 4.5;
          }
        }
      }

      ctx.globalAlpha = 1;
    };

    const refreshPalette = () => {
      palette = readGalaxyPalette();
      if (prefersReducedMotion) {
        drawFrame(0);
      }
    };

    const colorSchemeMedia = window.matchMedia('(prefers-color-scheme: dark)');
    const metaObserver = new MutationObserver(refreshPalette);
    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      metaObserver.observe(colorSchemeMeta, { attributes: true, attributeFilter: ['content'] });
    }
    metaObserver.observe(document.head, { childList: true });

    const loop = (now: number) => {
      if (!document.hidden && !prefersReducedMotion) {
        const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        drawFrame(dtSec);
      } else {
        lastTime = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };

    const handleReducedMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      window.cancelAnimationFrame(rafId);
      if (prefersReducedMotion) {
        drawFrame(0);
      } else {
        lastTime = window.performance.now();
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastTime = window.performance.now();
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    colorSchemeMedia.addEventListener('change', refreshPalette);
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

    drawFrame(0);
    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      colorSchemeMedia.removeEventListener('change', refreshPalette);
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
      metaObserver.disconnect();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse at 20% 20%, var(--galaxy-bg-mid) 0%, var(--galaxy-bg-start) 52%, var(--galaxy-bg-end) 100%)',
      }}
    >
      {/* 3 Lapisan Nebula Parallax — radial gradient lembut murni tanpa filter blur berat */}
      <div
        ref={nebulaPrimaryRef}
        className="absolute -left-32 -top-32 h-[34rem] w-[34rem] rounded-full will-change-transform sm:h-[46rem] sm:w-[46rem]"
        style={{
          background:
            'radial-gradient(circle, var(--galaxy-nebula-1) 0%, color-mix(in srgb, var(--galaxy-nebula-1) 40%, transparent) 38%, transparent 72%)',
        }}
      />

      <div
        ref={nebulaSecondaryRef}
        className="absolute -bottom-40 -right-32 h-[36rem] w-[36rem] rounded-full will-change-transform sm:h-[48rem] sm:w-[48rem]"
        style={{
          background:
            'radial-gradient(circle, var(--galaxy-nebula-2) 0%, color-mix(in srgb, var(--galaxy-nebula-2) 40%, transparent) 38%, transparent 72%)',
        }}
      />

      <div
        ref={nebulaTertiaryRef}
        className="absolute left-1/2 top-1/3 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full will-change-transform sm:h-[36rem] sm:w-[36rem]"
        style={{
          background:
            'radial-gradient(circle, var(--galaxy-nebula-3) 0%, color-mix(in srgb, var(--galaxy-nebula-3) 35%, transparent) 36%, transparent 70%)',
        }}
      />

      {/* Starfield & Konstelasi Interaktif */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
});

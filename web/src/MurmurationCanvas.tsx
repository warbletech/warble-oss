
/**
 * Murmuration hero background: a three.js flock of points.
 * Ported from the boids "doing research" canvas in warble-murmurration
 * (labs/frontend/birds.js): birds wander, then flock toward research targets.
 * three is loaded lazily (dynamic import) only when the canvas is on screen,
 * and not at all when the visitor prefers reduced motion.
 */
import { useEffect, useRef } from "react";

type Props = { className?: string; color?: number; count?: number };

export default function MurmurationCanvas({ className, color = 0x2dd4bf, count = 420 }: Props) {
  const host = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let disposed = false;
    let cleanup = () => {};

    const start = async () => {
      const THREE = await import("three");
      if (disposed || !el) return;

      const width = el.clientWidth || 800;
      const height = el.clientHeight || 400;
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.domElement.setAttribute("aria-hidden", "true");
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 100);
      camera.position.z = 14;

      const pos = new Float32Array(count * 3);
      const vel = new Float32Array(count * 3);
      for (let i = 0; i < count * 3; i++) {
        pos[i] = (Math.random() - 0.5) * 16;
        vel[i] = (Math.random() - 0.5) * 0.05;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ color, size: 0.09, transparent: true, opacity: 0.85 });
      const points = new THREE.Points(geo, mat);
      scene.add(points);

      // Research targets the flock moves between (as in birds.js).
      const targets = [
        new THREE.Vector3(-5, 2, 0),
        new THREE.Vector3(5, 1, -2),
        new THREE.Vector3(0, -3, 1),
        new THREE.Vector3(-2, -1, -3),
      ];
      let t = 0;
      let raf = 0;
      let visible = true;

      const step = () => {
        raf = requestAnimationFrame(step);
        if (!visible) return;
        t += 0.004;
        const a = targets[Math.floor(t) % targets.length];
        const b = targets[(Math.floor(t) + 1) % targets.length];
        const f = t % 1;
        const tx = a.x + (b.x - a.x) * f, ty = a.y + (b.y - a.y) * f, tz = a.z + (b.z - a.z) * f;
        for (let i = 0; i < count; i++) {
          const k = i * 3;
          const wobble = Math.sin(t * 6 + i) * 0.002;
          vel[k] += (tx - pos[k]) * 0.0006 + wobble;
          vel[k + 1] += (ty - pos[k + 1]) * 0.0006 + wobble;
          vel[k + 2] += (tz - pos[k + 2]) * 0.0006;
          vel[k] *= 0.985; vel[k + 1] *= 0.985; vel[k + 2] *= 0.985;
          pos[k] += vel[k]; pos[k + 1] += vel[k + 1]; pos[k + 2] += vel[k + 2];
        }
        geo.attributes.position.needsUpdate = true;
        points.rotation.y = Math.sin(t) * 0.2;
        renderer.render(scene, camera);
      };
      step();

      const onResize = () => {
        const w = el.clientWidth || width, h = el.clientHeight || height;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      window.addEventListener("resize", onResize);
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
      io.observe(el);

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        io.disconnect();
        geo.dispose();
        mat.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    };

    // Defer until the hero is actually on screen.
    const gate = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { gate.disconnect(); void start(); }
    });
    gate.observe(el);

    return () => { disposed = true; gate.disconnect(); cleanup(); };
  }, [color, count]);

  return <div ref={host} className={className} aria-hidden="true" />;
}

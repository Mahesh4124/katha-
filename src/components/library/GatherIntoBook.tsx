import { useEffect, useRef } from "react";

type Rect = { x: number; y: number; width: number; height: number };

/**
 * A saved passage gathering itself into a book.
 *  1. Settle   — the first words sit where they were typed.
 *  2. Disperse — they lift and drift apart like ash over a lamp.
 *  3. Gather   — they draw together into one point, and a book forms in their light.
 *  4. Shelve   — the book glides down to its place on the shelf.
 * Runs only after the book is already saved, so the animation never claims more than happened.
 */
export function GatherIntoBook({
  words,
  title,
  image,
  from,
  target,
  onDone,
}: {
  words: string[];
  title: string;
  image: string;
  from: Rect;
  target: () => Rect | null;
  onDone: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const root = rootRef.current;
    const book = bookRef.current;
    if (!root || !book) return;
    const spans = Array.from(root.querySelectorAll<HTMLElement>("[data-gather-word]"));
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx = vw / 2;
    const cy = vh * 0.42;

    // Lay the words out roughly as they appeared in the text box.
    const pad = 14;
    let x = from.x + pad;
    let y = from.y + pad;
    const lineH = 26;
    const places = spans.map((el) => {
      const w = el.offsetWidth;
      if (x + w > from.x + from.width - pad) {
        x = from.x + pad;
        y += lineH;
      }
      const p = { x, y: Math.min(y, from.y + from.height - lineH) };
      x += w + 7;
      el.style.left = p.x + "px";
      el.style.top = p.y + "px";
      return p;
    });

    const anims: Animation[] = [];
    spans.forEach((el, i) => {
      const p = places[i];
      const angle = (i * 137.5 * Math.PI) / 180;
      const drift = 40 + ((i * 53) % 70);
      const dx = Math.cos(angle) * drift;
      const dy = Math.sin(angle) * drift - 30;
      const rot = ((i * 47) % 40) - 20;
      const toX = cx - p.x - el.offsetWidth / 2;
      const toY = cy - p.y - 10;
      const a = el.animate(
        [
          { transform: "translate(0,0)", opacity: 0, filter: "blur(0px)", offset: 0 },
          { transform: "translate(0,0)", opacity: 1, filter: "blur(0px)", offset: 0.12 },
          {
            transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg)`,
            opacity: 0.95,
            filter: "blur(0.4px)",
            offset: 0.45,
          },
          {
            transform: `translate(${toX}px, ${toY}px) rotate(${rot * 2}deg) scale(0.25)`,
            opacity: 0,
            filter: "blur(3px)",
            offset: 1,
          },
        ],
        {
          duration: 1650,
          delay: i * 14,
          easing: "cubic-bezier(0.45, 0, 0.2, 1)",
          fill: "both",
        },
      );
      anims.push(a);
    });

    const form = book.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.4)", opacity: 0, filter: "blur(8px)" },
        { transform: "translate(-50%, -50%) scale(1.04)", opacity: 1, filter: "blur(0px)" },
        { transform: "translate(-50%, -50%) scale(1)", opacity: 1, filter: "blur(0px)" },
      ],
      { duration: 900, delay: 1200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" },
    );
    anims.push(form);

    let cancelled = false;
    form.finished
      .then(async () => {
        if (cancelled) return;
        const t = target();
        const bw = book.offsetWidth;
        const tx = t ? t.x + t.width / 2 - cx : 0;
        const ty = t ? t.y + t.height / 2 - cy : vh * 0.3;
        const scale = t ? Math.max(0.4, Math.min(1.6, t.width / bw)) : 0.6;
        const shelve = book.animate(
          [
            { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
            {
              transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(${scale})`,
              opacity: t ? 1 : 0,
            },
          ],
          { duration: 820, delay: 260, easing: "cubic-bezier(0.6, 0, 0.2, 1)", fill: "both" },
        );
        anims.push(shelve);
        await shelve.finished;
        if (!cancelled) done.current();
      })
      .catch(() => {
        /* cancelled on unmount */
      });
    return () => {
      cancelled = true;
      anims.forEach((a) => a.cancel());
    };
    // Runs once per gathering; inputs are captured at the moment of saving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={rootRef} className="katha-gather" aria-hidden="true" data-gather>
      <div className="katha-gather__veil" />
      {words.map((w, i) => (
        <span key={i} data-gather-word className="katha-gather__word">
          {w}
        </span>
      ))}
      <div ref={bookRef} className="katha-gather__book">
        <span className="katha-gather__glow" />
        <span className="katha-cover-photo" style={{ backgroundImage: 'url("' + image + '")' }} />
        <span className="katha-cover-tint" />
        <span className="katha-cover-ornament">✦</span>
        <span className="katha-cover-title">
          <small>KATHA EDITION</small>
          <strong>{title}</strong>
        </span>
        <span className="katha-cover-pages" />
      </div>
      <p className="katha-gather__caption" role="status">
        Saved on this device
      </p>
    </div>
  );
}

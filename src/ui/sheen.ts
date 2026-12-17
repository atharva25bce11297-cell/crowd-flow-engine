import type React from 'react';

/** Updates CSS custom properties (--sheen-x, --sheen-y) for .sheen-card radial hover sheen. */
export function handleSheenMove(e: React.MouseEvent<HTMLElement>) {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--sheen-x', `${e.clientX - rect.left}px`);
  el.style.setProperty('--sheen-y', `${e.clientY - rect.top}px`);
}

"use client";

import { useState } from "react";
import { cn } from "@/components/ui";

export type DayPoint = { date: string; label: string; value: number; orders: number };

const H = 210; // plot height (px in viewBox units)
const PAD = { top: 12, right: 8, bottom: 26, left: 52 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / exp;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * exp;
}

const compact = (v: number) => (v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${+(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k` : String(v));

/** Daily sales as thin bars with a hover tooltip. One series, so no legend: the card title names it. */
export function SalesChart({ days, currency }: { days: DayPoint[]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const plotW = W - PAD.left - PAD.right;
  const max = niceMax(Math.max(...days.map((d) => d.value)));
  const slot = plotW / days.length;
  const barW = Math.max(4, Math.min(slot - 6, slot * 0.6)); // thin bars, clear gap between them
  const y = (v: number) => PAD.top + H - (v / max) * H;
  const ticks = [0, max / 2, max];
  const fmt = (v: number) => `${currency === "RWF" ? "RF" : currency} ${v.toLocaleString("en-RW")}`;
  const empty = days.every((d) => d.value === 0);
  const h = hover !== null ? days[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${PAD.top + H + PAD.bottom}`} className="h-auto w-full" role="img" aria-label="Daily sales for the last 30 days" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e4e4e7" strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-zinc-400 text-[11px]">{compact(t)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const top = y(d.value);
          const bh = PAD.top + H - top;
          const r = Math.min(4, barW / 2, bh);
          return (
            <g key={d.date}>
              {d.value > 0 && (
                // Rounded data end, square at the baseline.
                <path
                  d={`M${x},${PAD.top + H} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${PAD.top + H} Z`}
                  className={cn("transition-colors", hover === null || hover === i ? "fill-brand-600" : "fill-brand-300")}
                />
              )}
              {/* Hit target: the full column, wider than the bar */}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
              {(i % 5 === 0 || i === days.length - 1) && (
                <text x={x + barW / 2} y={PAD.top + H + 17} textAnchor="middle" className="fill-zinc-400 text-[11px]">{d.label}</text>
              )}
            </g>
          );
        })}
        {hover !== null && <line x1={PAD.left + hover * slot + slot / 2} x2={PAD.left + hover * slot + slot / 2} y1={PAD.top} y2={PAD.top + H} stroke="#a1a1aa" strokeDasharray="2 3" pointerEvents="none" />}
      </svg>
      {empty && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-zinc-400">No sales in the last 30 days yet</p>}
      {h && (
        <div
          className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{
            left: `${((PAD.left + (hover! + 0.5) * slot) / W) * 100}%`,
            // Keep the tooltip inside the card near either edge.
            transform: `translateX(${hover! > days.length * 0.8 ? "-100%" : hover! < days.length * 0.15 ? "0" : "-50%"})`,
          }}
        >
          <p className="font-medium text-zinc-900">{h.label}</p>
          <p className="mt-0.5 text-zinc-600">{fmt(h.value)}</p>
          <p className="text-zinc-500">{h.orders} {h.orders === 1 ? "order" : "orders"}</p>
        </div>
      )}
      <table className="sr-only">
        <caption>Daily sales, last 30 days</caption>
        <thead><tr><th>Day</th><th>Sales</th><th>Orders</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><td>{d.label}</td><td>{fmt(d.value)}</td><td>{d.orders}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export type BarItem = { label: string; value: number; display: string; hint?: string };

/** Ranked horizontal bars (magnitude across categories), one hue, values in text ink. */
export function BarList({ items, empty }: { items: BarItem[]; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length || items.every((i) => i.value === 0)) return <p className="px-5 py-10 text-center text-sm text-zinc-400">{empty}</p>;
  return (
    <ul className="space-y-3 px-5 py-4">
      {items.map((it) => (
        <li key={it.label} title={it.hint ? `${it.label}: ${it.hint}` : undefined} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-zinc-700">{it.label}</span>
            <span className="shrink-0 font-medium tabular-nums text-zinc-900">{it.display}</span>
          </div>
          <div className="h-2 rounded-sm bg-zinc-100">
            <div className="h-2 rounded-sm bg-brand-600 transition-[width] duration-700 group-hover:bg-brand-700" style={{ width: `${Math.max(2, (it.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

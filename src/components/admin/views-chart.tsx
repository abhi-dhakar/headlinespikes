"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { ChartPoint } from "@/server/admin";

/**
 * View-spikes-over-time chart (Recharts).
 * Colours reference the oklch theme vars so dark mode just works.
 * Loaded via `next/dynamic { ssr: false }` from the pages that use it.
 */
export function ViewsChart({
  data,
  height = 280,
}: {
  data: ChartPoint[];
  height?: number;
}) {
  return (
    <div style={{ height }} className="w-full" role="img" aria-label="Views over time">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <defs>
            <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--color-border)"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={56}
          />
          <Tooltip
            cursor={{ stroke: "var(--color-primary)", strokeOpacity: 0.3 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const point = payload[0]?.payload as ChartPoint | undefined;
              return (
                <div className="rounded-lg border bg-background px-3 py-2 text-xs shadow-md">
                  <p className="font-semibold">{label}</p>
                  <p className="text-muted-foreground">
                    {point?.views.toLocaleString("en-IN")} views
                  </p>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="views"
            stroke="var(--color-primary)"
            strokeWidth={2}
            fill="url(#viewsFill)"
            dot={false}
            activeDot={{ r: 4, fill: "var(--color-primary)" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";

import type { ChartPoint } from "@/server/admin";

// `ssr: false` is only legal inside client components — this wrapper keeps
// Recharts entirely out of the server render.
const ViewsChart = dynamic(
  () => import("@/components/admin/views-chart").then((mod) => mod.ViewsChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[280px] w-full animate-pulse rounded-lg bg-muted" />
    ),
  },
);

export function ViewsChartPanel({
  data,
  height = 280,
}: {
  data: ChartPoint[];
  height?: number;
}) {
  return <ViewsChart data={data} height={height} />;
}

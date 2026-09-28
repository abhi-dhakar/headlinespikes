import type { ProviderTrend } from "./types";

export interface TrendProviderOptions {
  country: string;
  limit?: number;
}

export interface TrendProvider {
  readonly id: string;
  getTrendingTopics(options: TrendProviderOptions): Promise<ProviderTrend[]>;
}

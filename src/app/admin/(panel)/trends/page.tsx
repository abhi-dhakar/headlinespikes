import { listTrendsForAdmin, DEFAULT_TRENDS_COUNTRY } from "@/server/ai-news/trend-repository";
import { getCategories } from "@/server/categories";
import { TrendsDashboard } from "@/components/admin/trends/trends-dashboard";

export const metadata = { title: "AI Trending News" };

export default async function AdminTrendsPage() {
  const [trends, categories] = await Promise.all([
    listTrendsForAdmin({ country: DEFAULT_TRENDS_COUNTRY, range: "all" }),
    getCategories(),
  ]);

  return (
    <TrendsDashboard
      initialTrends={trends}
      initialCountry={DEFAULT_TRENDS_COUNTRY}
      categories={categories.map((category) => ({ name: category.name, slug: category.slug }))}
      integrations={{
        aiConfigured: Boolean(process.env.AI_API_KEY),
        researchConfigured: Boolean(process.env.TAVILY_API_KEY),
        trendProvider: process.env.TRENDS_PROVIDER?.trim() || "google-rss",
      }}
    />
  );
}

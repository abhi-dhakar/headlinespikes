/**
 * ⚠️ TEMPORARY — DEV-ONLY MOCK (safe to delete)
 *
 * The sandbox preview has no PostgreSQL (and no route to Prisma's engine
 * binaries), so `MOCK_DB=1 npm run dev` swaps this module in for
 * `@/lib/prisma` via a webpack alias in `next.config.ts`. It serves fake
 * headlines so the header / trending ticker / homepage can be previewed.
 *
 * Without `MOCK_DB=1` this file is dead code — nothing imports it directly.
 * Delete it together with the `MOCK_DB` block in `next.config.ts` and the
 * `public/mock/` images once a real database is wired up.
 */

const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600_000);

const categories = [
  { id: "c1", name: "India", slug: "india" },
  { id: "c2", name: "World", slug: "world" },
  { id: "c3", name: "Business", slug: "business" },
  { id: "c4", name: "Technology", slug: "technology" },
  { id: "c5", name: "Sports", slug: "sports" },
  { id: "c6", name: "Entertainment", slug: "entertainment" },
];

const authors = [
  { id: "a1", name: "Meera Kapoor", bio: "Senior editor", avatar: "/mock/avatar-1.svg", email: "meera@example.com" },
  { id: "a2", name: "Rohan Verma", bio: "Tech correspondent", avatar: "/mock/avatar-2.svg", email: "rohan@example.com" },
  { id: "a3", name: "Ananya Iyer", bio: "Sports desk", avatar: "/mock/avatar-3.svg", email: "ananya@example.com" },
];

interface MockPost {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  tldr: string[];
  coverImage: string;
  viewCount: number;
  isTrending: boolean;
  status: string;
  publishedAt: Date;
  updatedAt: Date;
  categoryId: string;
  authorId: string;
  category: (typeof categories)[number];
  author: (typeof authors)[number];
}

const raw: Array<[string, string, string, number, number, number]> = [
  // title, slug, summary, viewCount, categoryIdx, hoursAgo
  ["Monsoon session ends with landmark data-protection bill cleared by both houses", "monsoon-session-data-protection-bill", "Parliament passes the long-debated digital privacy framework after a marathon final sitting.", 48210, 0, 2],
  ["Rupee climbs to 14-month high as foreign inflows hit record streak", "rupee-climbs-14-month-high", "The currency closed stronger for the ninth straight session, its best run since 2023.", 41032, 2, 4],
  ["Chandrayaan-style budget missions put ISRO ahead in the low-cost space race", "isro-low-cost-space-race", "A new report says India now launches satellites at a third of the global average cost.", 37855, 4, 6],
  ["Global chipmakers race to lock in AI supply deals ahead of 2027 cycle", "global-chipmakers-ai-supply-deals", "Three of the biggest foundries are booked out as demand forecasts balloon again.", 35120, 3, 8],
  ["Underdogs stun champions in a five-goal thriller to top the group", "underdogs-stun-champions-thriller", "A stoppage-time screamer seals the upset that nobody in the stadium saw coming.", 33480, 4, 10],
  ["Monsoon arrives early over the northern plains, planting window widens", "monsoon-arrives-early-northern-plains", "The weather office says sowing conditions are the best in a decade for wheat belts.", 29110, 0, 12],
  ["Streaming giants bet big on regional cinema as subscriptions plateau", "streaming-giants-regional-cinema", "Four major platforms announced record slates in Malayalam, Punjabi and Bhojpuri.", 26740, 5, 14],
  ["Central banks signal a coordinated pause as inflation cools across G20", "central-banks-signal-coordinated-pause", "Policymakers hint that the tightening cycle is finally over, markets cheer.", 24365, 1, 16],
  ["New expressway cuts Delhi–Jaipur drive to three and a half hours", "new-expressway-delhi-jaipur-drive", "The final stretch opens this weekend with toll-free trial runs for a month.", 22100, 0, 18],
  ["Open-source AI models close the gap with frontier lab releases", "open-source-ai-models-close-gap", "Benchmarks show the newest community models matching last year's best on reasoning.", 20875, 3, 20],
  ["T20 series decider heads to a sold-out evening under lights", "t20-series-decider-sold-out", "Both captains say the pitch will decide whether spin or pace dominates the finale.", 19620, 4, 22],
  ["Startups pivot to profitability as funding winter enters third year", "startups-pivot-to-profitability", "Layoffs are down and revenues are up — the sector's healthiest quarter since 2022.", 18430, 2, 26],
  ["Heritage city tram line reopens after a decade, commuters rejoice", "heritage-city-tram-line-reopens", "Restored carriages rolled out to ribbon-cuttings and full platforms at dawn.", 15290, 1, 30],
];

const posts: MockPost[] = raw.map(([title, slug, summary, viewCount, categoryIdx, hours], i) => {
  const category = categories[categoryIdx]!;
  const author = authors[i % authors.length]!;
  return {
    id: `p${i + 1}`,
    title,
    slug,
    summary,
    content: `<p>${summary}</p><p>Full story available when a real database is connected — this is mock preview data.</p>`,
    tldr: [summary, "Mock preview article.", "Delete prisma.mock.ts when done."],
    coverImage: `/mock/cover-${(i % 6) + 1}.svg`,
    viewCount,
    isTrending: i < 5,
    status: "PUBLISHED",
    publishedAt: hoursAgo(hours),
    updatedAt: hoursAgo(hours - 1 < 0 ? 0 : hours - 1),
    categoryId: category.id,
    authorId: author.id,
    category,
    author,
  };
});

const byViews = [...posts].sort((a, b) => b.viewCount - a.viewCount);

/** Minimal stand-in for the PrismaClient surface the public site touches. */
export const prisma = {
  post: {
    findMany: async (args?: {
      take?: number;
      where?: { slug?: string; category?: { slug?: string } };
    }) => {
      let rows = byViews;
      const where = args?.where;
      if (where?.slug) rows = rows.filter((p) => p.slug === where.slug);
      if (where?.category?.slug)
        rows = rows.filter((p) => p.category.slug === where.category?.slug);
      return rows.slice(0, args?.take ?? rows.length);
    },
    findFirst: async (args?: { where?: { slug?: string } }) =>
      (args?.where?.slug ? posts.find((p) => p.slug === args.where?.slug) : posts[0]) ?? null,
    // View-counter endpoint no-ops against the mock (nothing to persist).
    update: async () => ({}),
    updateMany: async () => ({ count: 0 }),
    count: async () => posts.length,
  },
  category: {
    findMany: async () => categories,
    findUnique: async (args?: { where?: { slug?: string } }) =>
      categories.find((c) => c.slug === args?.where?.slug) ?? null,
  },
  subscriber: { create: async () => ({}) },
  viewEvent: { create: async () => ({}), aggregate: async () => ({ _count: { id: 0 } }) },
} as unknown as import("@prisma/client").PrismaClient;

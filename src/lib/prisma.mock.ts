/**
 * ⚠️ TEMPORARY — DEV-ONLY MOCK (safe to delete)
 *
 * The sandbox preview has no PostgreSQL (and no route to Prisma's engine
 * binaries), so `MOCK_DB=1 npm run dev` swaps this module in for
 * `@/lib/prisma` via `src/lib/prisma.ts`. It serves fake headlines so the
 * header / trending ticker / homepage hero carousel / admin panels can be
 * previewed. Writes (hero toggles, reordering, saves) mutate the in-memory
 * rows, so admin interactions feel real for the length of the dev session.
 *
 * Without `MOCK_DB=1` this file is dead code — nothing imports it directly.
 * Delete it together with the `MOCK_DB` block in `next.config.ts` and the
 * `public/mock/` images once a real database is wired up.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

type AnyRecord = Record<string, any>;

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
  /** Curated into the homepage hero carousel (admin → Hero Stories). */
  showInHero: boolean;
  /** Manual slide position; null = not curated. */
  heroOrder: number | null;
  status: string;
  publishedAt: Date;
  updatedAt: Date;
  scheduledAt: Date | null;
  /** SEO keywords (editor "target keywords" field). */
  matchedKeywords: string[];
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
    // First three stories start curated so the hero carousel has slides to
    // show; everything else is switched on from admin → Hero Stories.
    showInHero: i < 3,
    heroOrder: i < 3 ? i : null,
    status: "PUBLISHED",
    publishedAt: hoursAgo(hours),
    updatedAt: hoursAgo(hours - 1 < 0 ? 0 : hours - 1),
    scheduledAt: null,
    matchedKeywords: [category.name.toLowerCase(), "india"],
    categoryId: category.id,
    authorId: author.id,
    category,
    author,
  };
});

// ── Query helpers (where / orderBy / select) ────────────────────────────────

function matchesWhere(post: MockPost, where: AnyRecord = {}): boolean {
  if (where.id !== undefined) {
    if (typeof where.id === "string" && post.id !== where.id) return false;
    if (where.id?.in && !where.id.in.includes(post.id)) return false;
  }
  if (where.slug !== undefined) {
    if (typeof where.slug === "string" && post.slug !== where.slug) return false;
    if (where.slug?.in && !where.slug.in.includes(post.slug)) return false;
  }
  if (where.status !== undefined) {
    if (typeof where.status === "string" && post.status !== where.status) return false;
    if (where.status?.not && post.status === where.status.not) return false;
    if (where.status?.in && !where.status.in.includes(post.status)) return false;
  }
  if (where.showInHero !== undefined && post.showInHero !== where.showInHero) return false;
  if (where.isTrending !== undefined && post.isTrending !== where.isTrending) return false;
  if (where.publishedAt?.lte && post.publishedAt > where.publishedAt.lte) return false;
  if (where.publishedAt?.gte && post.publishedAt < where.publishedAt.gte) return false;
  if (where.category?.slug && post.category.slug !== where.category.slug) return false;
  if (where.title?.contains) {
    const needle = String(where.title.contains).toLowerCase();
    if (!post.title.toLowerCase().includes(needle)) return false;
  }
  if (where.summary?.contains) {
    const needle = String(where.summary.contains).toLowerCase();
    if (!post.summary.toLowerCase().includes(needle)) return false;
  }
  if (Array.isArray(where.OR) && where.OR.length > 0) {
    if (!where.OR.some((clause: AnyRecord) => matchesWhere(post, clause))) return false;
  }
  return true;
}

function sortPosts(rows: MockPost[], orderBy: any): MockPost[] {
  const clauses: AnyRecord[] = Array.isArray(orderBy)
    ? orderBy
    : orderBy
      ? [orderBy]
      : [];

  return [...rows].sort((a, b) => {
    for (const clause of clauses) {
      for (const [key, spec] of Object.entries(clause)) {
        const desc = spec === "desc" || (spec as AnyRecord)?.sort === "desc";
        const nullsLast = (spec as AnyRecord)?.nulls === "last";
        const left = (a as AnyRecord)[key];
        const right = (b as AnyRecord)[key];
        const leftNull = left === null || left === undefined;
        const rightNull = right === null || right === undefined;

        if (leftNull || rightNull) {
          if (leftNull && rightNull) continue;
          const nullCmp = leftNull ? -1 : 1;
          return nullsLast ? -nullCmp : nullCmp;
        }

        let cmp: number;
        if (left instanceof Date && right instanceof Date) {
          cmp = left.getTime() - right.getTime();
        } else if (typeof left === "string") {
          cmp = left.localeCompare(right);
        } else {
          cmp = Number(left) - Number(right);
        }
        if (cmp !== 0) return desc ? -cmp : cmp;
      }
    }
    return 0;
  });
}

function projectRelation(row: AnyRecord, spec: any): AnyRecord {
  if (spec === true) return { ...row };
  const select = (spec as AnyRecord)?.select;
  if (!select) return { ...row };
  const out: AnyRecord = {};
  for (const [key, value] of Object.entries(select as AnyRecord)) {
    if (value) out[key] = row[key];
  }
  return out;
}

/** Fallbacks for columns added after a row was created (HMR-safe). */
const FIELD_DEFAULTS: AnyRecord = {
  tldr: [],
  scheduledAt: null,
  matchedKeywords: [],
  showInHero: false,
  heroOrder: null,
};

/** Apply a Prisma `select` / `include` projection to a mock row. */
function projectPost(post: MockPost, args: AnyRecord = {}): AnyRecord {
  const { select, include } = args;

  if (select) {
    const out: AnyRecord = {};
    for (const [key, value] of Object.entries(select as AnyRecord)) {
      if (!value) continue;
      if (key === "category") out.category = projectRelation(post.category as AnyRecord, value);
      else if (key === "author") out.author = projectRelation(post.author as AnyRecord, value);
      else if (key === "_count") out._count = { posts: 0 };
      else out[key] = (post as AnyRecord)[key] ?? FIELD_DEFAULTS[key];
    }
    return out;
  }

  const row: AnyRecord = { ...post };
  if (include) {
    for (const [key, value] of Object.entries(include as AnyRecord)) {
      if (!value) continue;
      if (key === "category") row.category = projectRelation(post.category as AnyRecord, value);
      if (key === "author") row.author = projectRelation(post.author as AnyRecord, value);
      if (key === "_count") row._count = { posts: 0 };
    }
  }
  return row;
}

/** Apply `data` (incl. `{ increment: n }`) to a mock row. */
function applyData(post: MockPost, data: AnyRecord): MockPost {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && "increment" in value) {
      (post as AnyRecord)[key] = Number((post as AnyRecord)[key] ?? 0) + Number(value.increment);
      continue;
    }
    (post as AnyRecord)[key] = value;
  }
  post.updatedAt = new Date();
  if (data.categoryId) {
    post.category = categories.find((c) => c.id === data.categoryId) ?? post.category;
  }
  if (data.authorId) {
    post.author = authors.find((a) => a.id === data.authorId) ?? post.author;
  }
  return post;
}

// ── Mock users (admin dev-login) ────────────────────────────────────────────

const users = [
  {
    id: "u1",
    name: "Aarav Sharma",
    email: "admin@headlinespikes.com",
    emailVerified: null,
    image: null,
    role: "ADMIN",
    createdAt: hoursAgo(24 * 30),
  },
  {
    id: "u2",
    name: "Meera Iyer",
    email: "editor@headlinespikes.com",
    emailVerified: null,
    image: null,
    role: "EDITOR",
    createdAt: hoursAgo(24 * 20),
  },
];

function projectUser(user: AnyRecord, select?: AnyRecord): AnyRecord {
  if (!select) return { ...user };
  const out: AnyRecord = {};
  for (const [key, value] of Object.entries(select)) {
    if (!value) continue;
    if (key === "accounts") out.accounts = [{ provider: "credentials" }];
    else if (key === "sessions") out.sessions = [];
    else out[key] = user[key];
  }
  return out;
}

// ── The fake client ────────────────────────────────────────────────────────

export const prisma = {
  post: {
    findMany: async (args: AnyRecord = {}) => {
      const rows = sortPosts(
        posts.filter((post) => matchesWhere(post, args.where ?? {})),
        args.orderBy,
      );
      const start = args.skip ?? 0;
      const end = args.take === undefined ? undefined : start + args.take;
      return rows.slice(start, end).map((post) => projectPost(post, args));
    },

    findFirst: async (args: AnyRecord = {}) =>
      sortPosts(posts.filter((post) => matchesWhere(post, args.where ?? {})), args.orderBy)
        .map((post) => projectPost(post, args))[0] ?? null,

    findUnique: async (args: AnyRecord = {}) => {
      const post = posts.find((candidate) => matchesWhere(candidate, args.where ?? {}));
      return post ? projectPost(post, args) : null;
    },

    create: async (args: AnyRecord = {}) => {
      const data = args.data ?? {};
      const post: MockPost = {
        id: `p${posts.length + 1}`,
        title: data.title ?? "Untitled",
        slug: data.slug ?? `story-${posts.length + 1}`,
        summary: data.summary ?? "",
        content: data.content ?? "",
        tldr: data.tldr ?? [],
        coverImage: data.coverImage ?? `/mock/cover-1.svg`,
        viewCount: data.viewCount ?? 0,
        isTrending: data.isTrending ?? false,
        showInHero: data.showInHero ?? false,
        heroOrder: data.heroOrder ?? null,
        status: data.status ?? "DRAFT",
        publishedAt: data.publishedAt ?? new Date(),
        updatedAt: new Date(),
        scheduledAt: data.scheduledAt ?? null,
        matchedKeywords: data.matchedKeywords ?? [],
        categoryId: data.categoryId ?? categories[0]!.id,
        authorId: data.authorId ?? authors[0]!.id,
        category: categories.find((c) => c.id === data.categoryId) ?? categories[0]!,
        author: authors.find((a) => a.id === data.authorId) ?? authors[0]!,
      };
      posts.unshift(post);
      return projectPost(post, args);
    },

    update: async (args: AnyRecord = {}) => {
      const post = posts.find((candidate) => matchesWhere(candidate, args.where ?? {}));
      if (!post) return {};
      applyData(post, args.data ?? {});
      return projectPost(post, args);
    },

    updateMany: async (args: AnyRecord = {}) => {
      const targets = posts.filter((post) => matchesWhere(post, args.where ?? {}));
      targets.forEach((post) => applyData(post, args.data ?? {}));
      return { count: targets.length };
    },

    delete: async (args: AnyRecord = {}) => {
      const index = posts.findIndex((post) => matchesWhere(post, args.where ?? {}));
      if (index === -1) return {};
      return projectPost(posts.splice(index, 1)[0]!, args);
    },

    deleteMany: async (args: AnyRecord = {}) => {
      const targets = posts.filter((post) => matchesWhere(post, args.where ?? {}));
      targets.forEach((post) => {
        const index = posts.indexOf(post);
        if (index > -1) posts.splice(index, 1);
      });
      return { count: targets.length };
    },

    count: async (args: AnyRecord = {}) =>
      posts.filter((post) => matchesWhere(post, args.where ?? {})).length,

    aggregate: async (args: AnyRecord = {}) => {
      const rows = posts.filter((post) => matchesWhere(post, args.where ?? {}));
      const result: AnyRecord = {};
      if (args._max) {
        result._max = Object.fromEntries(
          Object.keys(args._max).map((key) => {
            const values = rows
              .map((post) => (post as AnyRecord)[key])
              .filter((value): value is number => typeof value === "number");
            return [key, values.length > 0 ? Math.max(...values) : null];
          }),
        );
      }
      if (args._sum) {
        result._sum = Object.fromEntries(
          Object.keys(args._sum).map((key) => [
            key,
            rows.reduce((total, post) => total + Number((post as AnyRecord)[key] ?? 0), 0),
          ]),
        );
      }
      if (args._count) {
        result._count = Object.fromEntries(
          Object.keys(args._count).map((key) => [key, rows.length]),
        );
      }
      return result;
    },
  },

  category: {
    findMany: async (args: AnyRecord = {}) => {
      const rows = [...categories].sort((a, b) =>
        args.orderBy?.name === "desc" ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name),
      );
      return rows.map((category) => ({
        ...category,
        ...(args.include?._count
          ? {
              _count: {
                posts: posts.filter((post) => post.categoryId === category.id).length,
              },
            }
          : {}),
      }));
    },
    findUnique: async (args: AnyRecord = {}) => {
      const where = args.where ?? {};
      return (
        categories.find(
          (category) =>
            (where.slug && category.slug === where.slug) ||
            (where.id && category.id === where.id),
        ) ?? null
      );
    },
    findFirst: async (args: AnyRecord = {}) => {
      const where = args.where ?? {};
      return (
        categories.find(
          (category) =>
            (where.slug && category.slug === where.slug) ||
            (where.id && category.id === where.id) ||
            (where.name && category.name === where.name),
        ) ?? null
      );
    },
    create: async (args: AnyRecord = {}) => {
      const category = {
        id: `c${categories.length + 1}`,
        name: args.data?.name ?? "Category",
        slug: args.data?.slug ?? `category-${categories.length + 1}`,
      };
      categories.push(category);
      return { ...category };
    },
    delete: async (args: AnyRecord = {}) => {
      const index = categories.findIndex(
        (category) => category.id === args.where?.id || category.slug === args.where?.slug,
      );
      if (index === -1) return {};
      return categories.splice(index, 1)[0];
    },
    count: async () => categories.length,
  },

  author: {
    findMany: async () => authors.map((author) => ({ ...author })),
    findUnique: async (args: AnyRecord = {}) =>
      authors.find(
        (author) =>
          (args.where?.email && author.email === args.where.email) ||
          (args.where?.id && author.id === args.where.id),
      ) ?? null,
    upsert: async (args: AnyRecord = {}) => {
      const existing = authors.find(
        (author) => author.email === args.where?.email || author.id === args.where?.id,
      );
      if (existing) return { ...existing };
      const author = {
        id: `a${authors.length + 1}`,
        name: args.create?.name ?? "Author",
        bio: args.create?.bio ?? null,
        avatar: args.create?.avatar ?? null,
        email: args.create?.email ?? `author${authors.length + 1}@example.com`,
      };
      authors.push(author);
      return { ...author };
    },
  },

  user: {
    findUnique: async (args: AnyRecord = {}) => {
      const where = args.where ?? {};
      const user = users.find(
        (candidate) =>
          (where.email && candidate.email === where.email) ||
          (where.id && candidate.id === where.id),
      );
      return user ? projectUser(user, args.select) : null;
    },
    findMany: async (args: AnyRecord = {}) =>
      users.map((user) => projectUser(user, args.select)),
    count: async () => users.length,
  },

  subscriber: {
    create: async () => ({}),
    upsert: async () => ({}),
    count: async () => 0,
  },

  viewEvent: {
    create: async () => ({}),
    createMany: async () => ({ count: 0 }),
    deleteMany: async () => ({ count: 0 }),
    count: async () => 0,
    aggregate: async () => ({ _count: { id: 0 } }),
  },

  /** Analytics charts fall back to an empty series in mock mode. */
  $queryRaw: async () => [],
  $transaction: async (operations: Promise<unknown>[] | ((client: unknown) => Promise<unknown>)) =>
    Array.isArray(operations) ? Promise.all(operations) : Promise.resolve([]),
} as unknown as import("@prisma/client").PrismaClient;

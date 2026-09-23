/* eslint-disable no-console */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const AUTHORS = [
  {
    name: "Aarav Sharma",
    email: "aarav@headlinespikes.com",
    bio: "Senior technology correspondent covering AI, semiconductors and consumer hardware.",
    avatar: "https://i.pravatar.cc/150?img=12",
  },
  {
    name: "Meera Iyer",
    email: "meera@headlinespikes.com",
    bio: "Political editor reporting from New Delhi on policy, elections and governance.",
    avatar: "https://i.pravatar.cc/150?img=45",
  },
  {
    name: "Rahul Verma",
    email: "rahul@headlinespikes.com",
    bio: "Sports desk lead. Cricket, football and everything in between.",
    avatar: "https://i.pravatar.cc/150?img=68",
  },
  {
    name: "Sana Kapoor",
    email: "sana@headlinespikes.com",
    bio: "Business & markets journalist tracking startups, IPOs and the Indian economy.",
    avatar: "https://i.pravatar.cc/150?img=32",
  },
] as const;

const CATEGORIES = [
  { name: "Technology", slug: "technology" },
  { name: "Politics", slug: "politics" },
  { name: "Sports", slug: "sports" },
  { name: "Business", slug: "business" },
  { name: "Science", slug: "science" },
  { name: "Entertainment", slug: "entertainment" },
] as const;

type PostSeed = {
  title: string;
  slug: string;
  summary: string;
  tldr: string[];
  content: string;
  coverImage: string;
  categorySlug: string;
  authorEmail: string;
  viewCount: number;
  isTrending: boolean;
  hoursAgo: number;
  /** Curate into the homepage hero carousel (order follows POSTS order). */
  showInHero?: boolean;
};

const POSTS: PostSeed[] = [
  {
    title: "India's AI Mission Sanctions 4,000 GPUs to Startup Ecosystem",
    slug: "india-ai-mission-4000-gpus-startups",
    showInHero: true,
    summary:
      "TL;DR — The government will subsidise 4,000 GPUs for Indian startups, with applications opening next month under the IndiaAI Mission.",
    tldr: [
      "4,000 high-end GPUs to be allocated to startups at subsidised rates",
      "Applications open next month; priority for foundation models, healthcare and agri-AI",
      "Billed as the largest public compute subsidy in India's history",
    ],
    content: `New Delhi — In a move that could reshape the country's artificial-intelligence landscape, the IndiaAI Mission has announced that 4,000 high-end GPUs will be made available to startups at subsidised rates.\n\nOfficials said the compute capacity will be allocated through a transparent application process that opens next month. Priority will be given to teams building foundation models, healthcare AI and agricultural technology.\n\n"This is the single largest public compute subsidy in the country's history," said one official familiar with the plan. "We want Indian startups to stop renting compute from hyperscalers abroad and build here."\n\nIndustry bodies have welcomed the announcement, noting that compute cost remains the top barrier for domestic AI companies. Several founders, however, cautioned that allocation speed will determine the programme's success.`,
    coverImage:
      "https://images.unsplash.com/photo-1677442136019-21780ecad995?w=1200&q=80",
    categorySlug: "technology",
    authorEmail: "aarav@headlinespikes.com",
    viewCount: 48210,
    isTrending: true,
    hoursAgo: 2,
  },
  {
    title: "Parliament Clears Data Protection Amendment Bill After Marathon Session",
    slug: "parliament-clears-data-protection-amendment-bill",
    showInHero: true,
    summary:
      "TL;DR — The Data Protection Amendment Bill passed both Houses after a 14-hour session, tightening penalties for data breaches and exempting small businesses.",
    tldr: [
      "Bill passed both Houses after a marathon 14-hour session",
      "Heavier breach penalties; small businesses exempt from key requirements",
      "Tech companies get an 18-month compliance transition window",
    ],
    content: `New Delhi — Parliament cleared the Data Protection Amendment Bill on Wednesday after a marathon 14-hour session that stretched past midnight.\n\nThe Bill increases penalties for data breaches, introduces a graded compliance framework and exempts small businesses from several onerous requirements that drew criticism during public consultation.\n\nOpposition members secured a provision requiring an annual report from the Data Protection Board to be laid before both Houses. "Accountability cannot be an afterthought," one member said during the debate.\n\nTech companies will get an 18-month transition window to comply. Industry groups said the graded approach strikes a fair balance between user privacy and ease of doing business.`,
    coverImage:
      "https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?w=1200&q=80",
    categorySlug: "politics",
    authorEmail: "meera@headlinespikes.com",
    viewCount: 35870,
    isTrending: true,
    hoursAgo: 5,
  },
  {
    title: "India Clinch Series Thriller With Last-Ball Six in Mumbai",
    slug: "india-clinch-series-thriller-last-ball-six",
    showInHero: true,
    summary:
      "TL;DR — A last-ball six sealed a two-wicket win and a 3–1 series for India in front of a sold-out Wankhede crowd.",
    tldr: [
      "Last-ball six seals a two-wicket win and a 3–1 series for India",
      "Chasing 312, India needed 18 off the final over at the Wankhede",
      "Player of the Match: 84 off 51 balls plus a tight final over",
    ],
    content: `Mumbai — In one of the most dramatic finishes in recent memory, India clinched the series with a last-ball six at the Wankhede Stadium on Sunday night.\n\nChasing 312, India needed 18 off the final over. With wickets falling at regular intervals, the lower order held its nerve, and the finishing six sent the sold-out crowd into raptures.\n\nThe player of the match award went to the all-rounder who scored 84 off 51 balls and bowled a tight final over at the other end.\n\nThe visitors will regroup ahead of the decider of the tour — a three-match T20 series beginning Friday in Pune.`,
    coverImage:
      "https://images.unsplash.com/photo-1531415074968-036ba1b575da?w=1200&q=80",
    categorySlug: "sports",
    authorEmail: "rahul@headlinespikes.com",
    viewCount: 92340,
    isTrending: true,
    hoursAgo: 18,
  },
  {
    title: "Sensex Crosses 85,000 as FII Inflows Hit Record for the Quarter",
    slug: "sensex-crosses-85000-record-fii-inflows",
    summary:
      "TL;DR — Benchmark indices hit all-time highs as foreign institutional investors poured in record quarterly inflows, led by banking and IT stocks.",
    tldr: [
      "Sensex crosses 85,000 for the first time",
      "Record quarterly FII inflows; banking and IT stocks lead the rally",
      "Mutual-fund SIP flows at fresh highs for the eighth straight month",
    ],
    content: `Mumbai — The Sensex crossed the 85,000 mark for the first time on Tuesday, extending a rally powered by record foreign institutional inflows.\n\nFIIs have invested more this quarter than in any previous one, drawn by strong domestic earnings, stable inflation and a resilient monsoon outlook. Banking and IT stocks led the advance, with heavyweight lenders contributing the most points to the index.\n\nAnalysts cautioned that valuations in mid- and small-cap segments remain stretched, but said the macro backdrop — falling crude, a stable rupee and robust GST collections — supports the rally through the festive quarter.\n\nRetail participation continues to deepen, with systematic investment plan flows into mutual funds touching fresh highs for the eighth consecutive month.`,
    coverImage:
      "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=1200&q=80",
    categorySlug: "business",
    authorEmail: "sana@headlinespikes.com",
    viewCount: 27650,
    isTrending: true,
    hoursAgo: 9,
  },
  {
    title: "ISRO Successfully Tests Reusable Launch Vehicle in Landing Experiment",
    slug: "isro-reusable-launch-vehicle-landing-test",
    summary:
      "TL;DR — ISRO's reusable launch vehicle completed a precision autonomous landing, a key step toward cutting launch costs by up to 80%.",
    tldr: [
      "ISRO's reusable launch vehicle nails a precision autonomous runway landing",
      "Validates guidance, navigation and control for orbital re-entry",
      "Could cut launch costs by up to 80%; orbital demo is next",
    ],
    content: `Bengaluru — ISRO achieved another milestone in its reusable launch vehicle programme on Monday, completing a precision autonomous landing experiment at the aeronautical test range.\n\nThe winged vehicle was carried aloft by a helicopter, released at altitude, and glided back to a runway landing with metre-level accuracy — validating the guidance, navigation and control systems required for orbital re-entry missions.\n\nScientists say the technology could eventually reduce launch costs by up to 80%, dramatically improving India's competitiveness in the global commercial launch market.\n\nThe next phase will involve an orbital flight demonstration. No timeline has been announced, but officials called the landing "a huge confidence booster" for the programme.`,
    coverImage:
      "https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=1200&q=80",
    categorySlug: "science",
    authorEmail: "aarav@headlinespikes.com",
    viewCount: 41230,
    isTrending: true,
    hoursAgo: 26,
  },
  {
    title: "Monsoon Arrives Over Kerala Two Days Early, IMD Forecasts Above-Normal Rainfall",
    slug: "monsoon-arrives-kerala-early-above-normal-rainfall",
    summary:
      "TL;DR — The southwest monsoon made landfall over Kerala two days ahead of schedule; the IMD has forecast above-normal rainfall for most of the season.",
    tldr: [
      "Southwest monsoon hits Kerala two days ahead of schedule",
      "IMD forecasts above-normal rainfall across most subdivisions",
      "Tailwind for kharif sowing, rural demand and reservoir levels",
    ],
    content: `Thiruvananthapuram — The southwest monsoon arrived over Kerala on Saturday, two days earlier than its normal onset date, the India Meteorological Department confirmed.\n\nThe IMD has forecast above-normal rainfall across most subdivisions this season, a tailwind for kharif sowing, rural demand and reservoir levels.\n\nFarmers in the northern districts have already begun field preparation. Agricultural universities have issued advisories on seed varieties suited to a wetter-than-normal season.\n\nThe monsoon typically covers the entire country by mid-July. The IMD said the progression this year is expected to be swift, with the northwest and eastern India likely to receive onset within the normal window.`,
    coverImage:
      "https://images.unsplash.com/photo-1534088568595-a066f410bcda?w=1200&q=80",
    categorySlug: "science",
    authorEmail: "meera@headlinespikes.com",
    viewCount: 18420,
    isTrending: false,
    hoursAgo: 34,
  },
  {
    title: "Streaming Wars Heat Up: Three Major Studios Announce Bundled OTT Platform",
    slug: "three-studios-bundled-ott-platform-india",
    summary:
      "TL;DR — Three major studios will merge their Indian streaming apps into a single bundled platform launching before the festive season.",
    tldr: [
      "Three studios merge their Indian streaming apps into one bundled platform",
      "10,000+ titles including films, originals and live sports",
      "Launches before the festive season; ad-supported tier expected",
    ],
    content: `Mumbai — In a first for the Indian market, three major studios announced a bundled over-the-top streaming platform that will go live before the festive season.\n\nThe combined service will offer a single subscription across the studios' libraries — over 10,000 titles including films, originals and live sports — at a price point the companies say will undercut existing bundles.\n\nExecutives described the move as a response to subscriber fatigue and rising content costs. Analysts expect consolidation pressure on smaller regional platforms, while advertisers are being promised a single buying surface for premium inventory.\n\nPricing tiers, including an ad-supported plan, will be revealed at a launch event next month.`,
    coverImage:
      "https://images.unsplash.com/photo-1522869635100-9f4c5e86aa37?w=1200&q=80",
    categorySlug: "entertainment",
    authorEmail: "sana@headlinespikes.com",
    viewCount: 15980,
    isTrending: false,
    hoursAgo: 41,
  },
  {
    title: "New Labour Codes Notified: What Changes for Salaried Employees",
    slug: "new-labour-codes-salaried-employees-explainer",
    summary:
      "TL;DR — The four new labour codes have been notified; take-home salary, gratuity and overtime rules all change for salaried employees.",
    tldr: [
      "All four consolidated labour codes notified",
      "Allowances capped at 50% of CTC; PF and gratuity contributions rise",
      "Take-home pay dips slightly while retirement corpus accrues faster",
    ],
    content: `New Delhi — The government has notified the four consolidated labour codes, bringing decades-old labour law into a single framework and directly affecting salaried employees.\n\nKey changes include a redefined wage structure that will raise provident fund and gratuity contributions, a cap on allowances at 50% of cost-to-company, and formal recognition of overtime entitlements in several sectors.\n\nFor most employees, take-home pay will dip marginally while retirement corpus accrual accelerates. Employers have been given a transition window to restructure compensation.\n\nHR consultancies report a surge in requests to rework pay structures. Experts advise employees to review offer letters and payslips once the new components take effect.`,
    coverImage:
      "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=1200&q=80",
    categorySlug: "business",
    authorEmail: "rahul@headlinespikes.com",
    viewCount: 22110,
    isTrending: false,
    hoursAgo: 50,
  },
];

async function main(): Promise<void> {
  console.log("🌱 Seeding HeadlineSpikes database…");

  // ── Admin panel users (NextAuth) ────────────────────────────────────────
  await prisma.user.upsert({
    where: { email: "admin@headlinespikes.com" },
    update: { role: "ADMIN", name: "Asha Rathore" },
    create: {
      email: "admin@headlinespikes.com",
      name: "Asha Rathore",
      role: "ADMIN",
      emailVerified: new Date(),
    },
  });
  await prisma.user.upsert({
    where: { email: "editor@headlinespikes.com" },
    update: { role: "EDITOR", name: "Esha Menon" },
    create: {
      email: "editor@headlinespikes.com",
      name: "Esha Menon",
      role: "EDITOR",
      emailVerified: new Date(),
    },
  });

  const authors = new Map(
    (
      await Promise.all(
        AUTHORS.map((a) =>
          prisma.author.upsert({
            where: { email: a.email },
            update: { name: a.name, bio: a.bio, avatar: a.avatar },
            create: { ...a },
          }),
        ),
      )
    ).map((a) => [a.email, a] as const),
  );

  const categories = new Map(
    (
      await Promise.all(
        CATEGORIES.map((c) =>
          prisma.category.upsert({
            where: { slug: c.slug },
            update: { name: c.name },
            create: { ...c },
          }),
        ),
      )
    ).map((c) => [c.slug, c] as const),
  );

  const now = Date.now();
  let heroSlot = 0;

  for (const post of POSTS) {
    const author = authors.get(post.authorEmail);
    const category = categories.get(post.categorySlug);
    if (!author || !category) {
      throw new Error(`Seed integrity error for post "${post.slug}"`);
    }

    const publishedAt = new Date(now - post.hoursAgo * 60 * 60 * 1000);
    const showInHero = post.showInHero ?? false;
    // Curated slides keep the order they appear in this file.
    const heroOrder = showInHero ? heroSlot++ : null;

    await prisma.post.upsert({
      where: { slug: post.slug },
      update: {
        title: post.title,
        summary: post.summary,
        tldr: post.tldr,
        content: post.content,
        coverImage: post.coverImage,
        viewCount: post.viewCount,
        isTrending: post.isTrending,
        showInHero,
        heroOrder,
        publishedAt,
      },
      create: {
        title: post.title,
        slug: post.slug,
        summary: post.summary,
        tldr: post.tldr,
        content: post.content,
        coverImage: post.coverImage,
        categoryId: category.id,
        authorId: author.id,
        viewCount: post.viewCount,
        isTrending: post.isTrending,
        showInHero,
        heroOrder,
        publishedAt,
      },
    });
  }

  console.log(
    `✅ Seeded ${authors.size} authors, ${categories.size} categories and ${POSTS.length} posts.`,
  );

  // ── Synthetic view events (analytics chart data, last 7 days) ──────────
  await prisma.viewEvent.deleteMany({});
  const publishedPosts = await prisma.post.findMany({
    where: { status: "PUBLISHED" },
    select: { id: true, viewCount: true, publishedAt: true },
  });
  const events: { postId: string; createdAt: Date }[] = [];
  const nowMs = Date.now();
  for (const post of publishedPosts) {
    // ~1 event per 60 views, capped, weighted toward the last 48 h.
    const count = Math.min(Math.max(Math.round(post.viewCount / 600), 8), 160);
    for (let i = 0; i < count; i++) {
      const recencyBias = Math.random() ** 2; // skew to recent
      const ageMs = recencyBias * 7 * 24 * 60 * 60 * 1000;
      const createdAt = new Date(nowMs - ageMs);
      if (createdAt < post.publishedAt) continue;
      events.push({ postId: post.id, createdAt });
    }
  }
  if (events.length > 0) {
    await prisma.viewEvent.createMany({ data: events });
  }
  console.log(`📈 Seeded ${events.length} view events across 7 days.`);
}

main()
  .catch((error) => {
    console.error("❌ Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

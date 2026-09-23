-- Homepage hero carousel curation.
--
-- `showInHero` — editor toggle: only stories switched ON appear in the
--   homepage hero carousel (admin → Hero Stories).
-- `heroOrder`  — manual slide position (ascending, gaps allowed). NULL rows
--   sort last, then by publish date.

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "showInHero" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "posts" ADD COLUMN     "heroOrder" INTEGER;

-- CreateIndex
CREATE INDEX "post_hero_idx" ON "posts"("showInHero", "heroOrder" ASC, "publishedAt" DESC);

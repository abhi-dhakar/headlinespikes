-- CreateEnum
CREATE TYPE "story_status" AS ENUM ('DRAFT', 'PUBLISHED');

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "matchedKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "sourceName" VARCHAR(200),
ADD COLUMN     "sourceUrl" VARCHAR(2048),
ADD COLUMN     "status" "story_status" NOT NULL DEFAULT 'PUBLISHED';

-- CreateIndex
CREATE UNIQUE INDEX "posts_sourceUrl_key" ON "posts"("sourceUrl");

-- CreateIndex
CREATE INDEX "post_status_published_idx" ON "posts"("status", "publishedAt" DESC);

-- CreateIndex
CREATE INDEX "post_status_updated_idx" ON "posts"("status", "updatedAt" DESC);


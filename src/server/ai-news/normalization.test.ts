import assert from "node:assert/strict";
import test from "node:test";

import { GoogleTrendsRssProvider, parseGoogleTrendsRss } from "./google-trends-rss";
import { deduplicateProviderTrends, findSimilarTopic, isHighRiskTopic, isSensitiveNewsTopic, isTrendExpired, normalizeTrendQuery, parseApproxSearchVolume, topicSimilarity } from "./normalization";

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:ht="https://trends.google.com/trending/rss">
  <channel>
    <item>
      <title>Benjamin Satterley death</title>
      <ht:approx_traffic>2.1K+</ht:approx_traffic>
      <pubDate>Mon, 28 Sep 2026 10:00:00 GMT</pubDate>
      <category>Entertainment</category>
      <ht:related_search><ht:title>AEW tribute show</ht:title></ht:related_search>
    </item>
    <item><title>Market update</title><ht:approx_traffic>Breakout</ht:approx_traffic></item>
  </channel>
</rss>`;

test("normalizes accents, punctuation, common words and newsroom synonyms", () => {
  assert.equal(normalizeTrendQuery("PAC Dies at 40: AEW Star Benjamin Satterley"), "pac death 40 aew star benjamin satterley");
  assert.equal(normalizeTrendQuery("Beyoncé announces a new album"), "beyonce announces new album");
});

test("recognizes similar headline/query phrasing and avoids unrelated topics", () => {
  const match = findSimilarTopic("Benjamin Satterley death", [
    { title: "PAC Dies at 40: AEW Star Benjamin Satterley", summary: "The wrestler, known as PAC, has died." },
    { title: "Rupee climbs to a 14-month high", summary: "Currency markets move higher." },
  ]);
  assert.ok(match);
  assert.ok(match.similarity >= 0.72);
  assert.equal(topicSimilarity("Rupee high", "NBA finals begin tonight"), 0);
});

test("sensitive topics require more corroboration and high-risk topics need a primary source", () => {
  assert.equal(isSensitiveNewsTopic("Prime Minister announces new policy"), true);
  assert.equal(isHighRiskTopic("Prime Minister announces new policy"), true);
  assert.equal(isSensitiveNewsTopic("Beyonce announces new album"), false);
  assert.equal(isHighRiskTopic("Beyonce announces new album"), false);
  assert.equal(isHighRiskTopic("Benjamin Satterley dies at 40"), true);
});

test("deduplicates normalized RSS query rows", () => {
  const result = deduplicateProviderTrends([
    { query: "PAC dies at 40" },
    { query: "PAC death at 40" },
    { query: "Central bank decision" },
  ]);
  assert.equal(result.length, 2);
});

test("parses approximate provider traffic buckets without inventing breakout volume", () => {
  assert.equal(parseApproxSearchVolume("2.1K+"), 2_100);
  assert.equal(parseApproxSearchVolume("1.4M+"), 1_400_000);
  assert.equal(parseApproxSearchVolume("2,000+"), 2_000);
  assert.equal(parseApproxSearchVolume("Breakout"), null);
  assert.equal(parseApproxSearchVolume("unavailable"), null);
});

test("parses Google RSS volume, publication time and related query tags", () => {
  const rows = parseGoogleTrendsRss(RSS, "in", new Date("2026-09-28T12:00:00.000Z"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.country, "IN");
  assert.equal(rows[0]?.searchVolume, 2_100);
  assert.equal(rows[0]?.searchGrowth, null);
  assert.equal(rows[0]?.category, "Entertainment");
  assert.deepEqual(rows[0]?.relatedQueries, ["AEW tribute show"]);
  assert.equal(rows[1]?.searchVolume, null);
});

test("Trend provider timeout is surfaced as a replaceable provider error", async () => {
  const provider = new GoogleTrendsRssProvider(async () => new Response("", { status: 429 }));
  await assert.rejects(provider.getTrendingTopics({ country: "US" }), /rate limiting/i);
});

test("expires stale topics while retaining recent or future-dated observations", () => {
  const now = new Date("2026-09-28T12:00:00.000Z");
  assert.equal(isTrendExpired("2026-09-26T23:00:00.000Z", now), true);
  assert.equal(isTrendExpired("2026-09-28T11:00:00.000Z", now), false);
  assert.equal(isTrendExpired("invalid", now), true);
});

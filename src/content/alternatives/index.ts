import type { AlternativesContent } from "@/components/compare/alternatives-article";
import { blotato } from "./blotato";
import { buffer } from "./buffer";
import { manychat } from "./manychat";
import { metricool } from "./metricool";

// Each entry is a page at /alternatives/<slug>. Its card in the directory, the sitemap entry and
// the footer link come from src/lib/alternatives.ts; a test keeps the two lists the same.
export const ALTERNATIVES_CONTENT: AlternativesContent[] = [manychat, buffer, metricool, blotato];

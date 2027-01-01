import type { PricingContent } from "@/components/compare/pricing-article";
import { bufferPricing } from "./buffer";
import { hootsuitePricing } from "./hootsuite";
import { manychatPricing } from "./manychat";
import { metricoolPricing } from "./metricool";

// Each entry is a page at /guides/<slug>. Its card in the directory, the sitemap entry and its
// line in llms.txt come from src/lib/pricing-guides.ts; a test keeps the two lists the same.
export const PRICING_CONTENT: PricingContent[] = [manychatPricing, hootsuitePricing, metricoolPricing, bufferPricing];

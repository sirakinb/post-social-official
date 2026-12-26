import Link from "next/link";
import { ComingSoon, PageHeader } from "@/components/docs/parts";
import { SITE } from "@/lib/site";

// Nothing to read here yet, so search engines are asked to leave it out (and it is not in the
// sitemap) until the recipes are written. Links on the page are still followed.
export const metadata = {
  alternates: { canonical: `${SITE}/docs/guides` },
  title: "Docs: recipes · Post Social",
  description: "Ready-to-use prompts for common jobs.",
  robots: { index: false, follow: true },
};

export default function GuidesPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / Guides and recipes" title="Recipes" />
      <div className="mt-6">
        <ComingSoon>
          <p>This page will hold prompts you can paste into Claude or ChatGPT, such as scheduling a week of posts or sending one video to every platform. Each one will be tried against the real tools before it is listed.</p>
          <p>For now, <Link href="/docs/quickstart" className="text-accent hover:underline">the quickstart</Link> has a first prompt to try.</p>
        </ComingSoon>
      </div>
    </div>
  );
}

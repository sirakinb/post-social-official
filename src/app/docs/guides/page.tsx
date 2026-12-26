import { PageHeader } from "@/components/docs/parts";
import { RecipeBook } from "@/components/docs/recipe-book";
import { SITE } from "@/lib/site";

export const metadata = {
  alternates: { canonical: `${SITE}/docs/guides` },
  title: "Social media prompts for Claude and ChatGPT | Post Social",
  description: "Copy-and-paste prompts for Claude and ChatGPT that publish and schedule posts, answer comments and messages, set up automatic replies and read your analytics with Post Social.",
};

// The recipes: prompts a reader copies into their own AI assistant (src/lib/recipes.ts). The
// page only copies text. The prompts arrive in the page from the server, so a link to one
// recipe, search engines and /markdown/docs/guides all carry them.
export default function GuidesPage() {
  return (
    <div>
      <PageHeader label="Post Social / Docs / Guides and recipes" title="Recipes" />
      <RecipeBook />
    </div>
  );
}

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RECIPES, RECIPE_BY_SLUG, fillPrompt } from "@/lib/recipes";
import { RecipeBook } from "./recipe-book";

const STORAGE_KEY = "post-social.recipe-book.v1";

// The test browser has no <dialog> behaviour of its own: opening sets `open`, closing clears it
// and tells the page, as a real browser does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  Element.prototype.scrollIntoView = vi.fn();
});

let copiedText: string[] = [];

beforeEach(() => {
  copiedText = [];
  window.localStorage.clear();
  window.history.replaceState(null, "", "/docs/guides");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async (text: string) => void copiedText.push(text)) } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const entry = (slug: string) => document.getElementById(slug) as HTMLElement;
const toggleOf = (slug: string) => entry(slug).querySelector(".recipe-toggle") as HTMLButtonElement;
const promptOf = (slug: string) => document.getElementById(`prompt-${slug}`) as HTMLElement;
const openSlugs = () => Array.from(document.querySelectorAll(".recipe-entry.is-open")).map((element) => element.id);
const listed = () => Array.from(document.querySelectorAll<HTMLElement>(".recipe-entry")).filter((element) => !element.hidden).map((element) => element.id);
const searchBox = () => screen.getByRole("searchbox", { name: "Search recipes" });
const search = (text: string) => fireEvent.change(searchBox(), { target: { value: text } });
const dialog = () => document.querySelector("dialog[open]") as HTMLElement;
const savedButton = () => screen.getByRole("button", { name: "Saved recipes" });
const select = (index: number, value: string) => fireEvent.change(document.querySelectorAll(".recipe-filters select")[index], { target: { value } });
const [LEVEL, PLATFORM, GOAL] = [0, 1, 2];

// The page reads the address and saved bookmarks just after it appears.
async function show(hash = "") {
  if (hash) window.history.replaceState(null, "", `/docs/guides${hash}`);
  const view = render(<RecipeBook />);
  await act(async () => {
    await new Promise((done) => setTimeout(done, 5));
  });
  return view;
}

describe("the recipes list", () => {
  it("says how many prompts there are and starts with the first one open", async () => {
    await show();
    expect(screen.getByText(/^Choose from 36 prompts for ChatGPT or Claude\./)).toBeInTheDocument();
    expect(openSlugs()).toEqual(["caption-options"]);
    expect(toggleOf("caption-options")).toHaveAttribute("aria-expanded", "true");
    expect(toggleOf("calendar")).toHaveAttribute("aria-expanded", "false");
    expect(listed()).toHaveLength(36);
  });

  it("groups the recipes under four headings with stable anchors and a count each", async () => {
    await show();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Beginner", "Intermediate", "Advanced", "Reel walkthrough"]);
    for (const id of ["beginner", "intermediate", "advanced"]) {
      const section = document.getElementById(id) as HTMLElement;
      expect(section.querySelectorAll(".recipe-entry")).toHaveLength(12);
      expect(section.querySelector(".recipe-group span")).toHaveTextContent("12");
    }
    expect(document.getElementById("walkthrough")).toContainElement(screen.getByRole("heading", { name: "Reel walkthrough" }));
  });

  it("gives every element its own id", async () => {
    await show();
    const ids = Array.from(document.querySelectorAll("[id]")).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const recipe of RECIPES) expect(entry(recipe.slug)).toBeInTheDocument();
  });

  it("holds every prompt in the page, open or not, with its platforms and what it does", async () => {
    await show();
    for (const recipe of RECIPES) {
      expect(promptOf(recipe.slug).textContent).toBe(recipe.prompt);
      const head = toggleOf(recipe.slug);
      expect(head).toHaveTextContent(recipe.title);
      expect(head).toHaveTextContent(recipe.platforms.join(", "));
      expect(head).toHaveTextContent(recipe.action);
    }
    expect(within(entry("publish-text")).getByText("Publishes now")).toHaveClass("recipe-live");
    expect(within(entry("calendar")).getByText("Read only")).not.toHaveClass("recipe-live");
  });

  it("opens one recipe at a time and puts it in the address", async () => {
    await show();
    fireEvent.click(toggleOf("calendar"));
    expect(openSlugs()).toEqual(["calendar"]);
    expect(window.location.hash).toBe("#calendar");
    expect(document.getElementById("recipe-caption-options")).not.toBeVisible();
    expect(within(entry("calendar")).getByText("The city whose local time you want to use.")).toBeVisible();
    expect(within(entry("calendar")).getByText("You’ll see a week of posts in your local time. Nothing changes.")).toBeVisible();

    fireEvent.click(toggleOf("calendar"));
    expect(openSlugs()).toEqual([]);
    expect(window.location.hash).toBe("");
  });

  it("links the walkthrough to its four steps and the all-in-one recipe", async () => {
    await show();
    const links = within(document.getElementById("walkthrough") as HTMLElement).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["#trial-reel", "#comment-to-dm", "#guide-drop-off", "#four-winners", "#trial-reel-to-leads"]);
    for (const link of links) expect(RECIPE_BY_SLUG.has((link.getAttribute("href") ?? "").slice(1))).toBe(true);
  });
});

describe("searching and filtering", () => {
  it("narrows the list as you type, shows the count and opens the first match", async () => {
    await show();
    search("trial reels");
    expect(listed()).toEqual(["trial-reel", "trial-reel-to-leads", "compare-trials", "four-winners"]);
    expect(document.querySelector(".recipe-applied [role=status]")).toHaveTextContent("4 recipes");
    expect(openSlugs()).toEqual(["trial-reel"]);
    expect(document.getElementById("beginner")).not.toBeVisible();
    expect(document.querySelector("#intermediate .recipe-group span")).toHaveTextContent("1");
    expect(document.querySelector("#advanced .recipe-group span")).toHaveTextContent("3");
  });

  it("links only to the sections still shown, and hides the walkthrough while narrowed", async () => {
    await show();
    const jumps = () => Array.from(document.querySelectorAll<HTMLElement>(".recipe-jumps a")).filter((link) => !link.hidden).map((link) => link.getAttribute("href"));
    expect(jumps()).toEqual(["#beginner", "#intermediate", "#advanced", "#walkthrough"]);
    search("trial reels");
    expect(jumps()).toEqual(["#intermediate", "#advanced"]);
    expect(document.getElementById("walkthrough")).not.toBeVisible();
    search("captions for a photo");
    expect(listed()).toEqual(["caption-options"]);
    // One section left: nothing to jump between.
    expect(document.querySelector(".recipe-jumps")).not.toBeVisible();
  });

  it("says so when nothing matches, and one press brings everything back", async () => {
    await show();
    search("zzzz");
    expect(listed()).toEqual([]);
    expect(screen.getByRole("heading", { name: "No recipes found" })).toBeVisible();
    expect(screen.getByText("Try a shorter search or clear the filters.")).toBeVisible();
    expect(document.querySelector(".recipe-applied [role=status]")).toHaveTextContent("0 recipes");
    fireEvent.click(screen.getByRole("button", { name: "See all recipes" }));
    expect(listed()).toHaveLength(36);
    expect(searchBox()).toHaveValue("");
    expect(searchBox()).toHaveFocus();
    expect(openSlugs()).toEqual(["caption-options"]);
    expect(document.querySelector(".recipe-empty")).not.toBeVisible();
  });

  it("filters by level, platform and goal together, and counts the filters on the button", async () => {
    await show();
    const filters = screen.getByRole("button", { name: "Filters" });
    expect(filters).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(filters);
    expect(filters).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("recipe-filters")).toBeVisible();

    select(LEVEL, "Advanced");
    expect(listed()).toHaveLength(12);
    select(GOAL, "Automate");
    expect(listed()).toEqual(["trial-reel-to-leads", "story-replies", "threads-reply"]);
    select(PLATFORM, "Threads");
    expect(listed()).toEqual(["threads-reply"]);
    expect(screen.getByRole("button", { name: "Filters (3)" })).toBeInTheDocument();
    expect(document.querySelector(".recipe-applied [role=status]")).toHaveTextContent("Advanced · Threads · Automate · 1 recipe");
    expect(openSlugs()).toEqual(["threads-reply"]);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(document.getElementById("recipe-filters")).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Filters (3)" })).toHaveFocus();
  });

  it("keeps recipes for all platforms when one platform is chosen", async () => {
    await show();
    select(PLATFORM, "LinkedIn");
    expect(listed()).toEqual(expect.arrayContaining(["first-draft", "calendar", "one-launch"]));
    expect(listed()).not.toContain("caption-options");
  });

  it("resets the filters but keeps the search, and clears both with Clear all", async () => {
    await show();
    search("reel");
    select(LEVEL, "Beginner");
    expect(listed()).toEqual(["check-post"]);
    fireEvent.click(screen.getByRole("button", { name: "Filters (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(searchBox()).toHaveValue("reel");
    expect(listed().length).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(searchBox()).toHaveValue("");
    expect(listed()).toHaveLength(36);
    expect(document.querySelector(".recipe-applied")).not.toBeVisible();
    expect(document.getElementById("walkthrough")).toBeVisible();
  });

  it("closes the filters on Escape or a press elsewhere, and focuses the search on a slash", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.getElementById("recipe-filters")).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Filters" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("heading", { name: "Beginner" }));
    expect(document.getElementById("recipe-filters")).not.toBeVisible();

    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(searchBox()).toHaveFocus();
  });
});

describe("direct links", () => {
  it("opens the recipe the address names", async () => {
    await show("#guide-drop-off");
    expect(openSlugs()).toEqual(["guide-drop-off"]);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("opens the first recipe of a level for a link to the level", async () => {
    await show("#intermediate");
    expect(openSlugs()).toEqual(["one-video-three-platforms"]);
    act(() => {
      window.history.replaceState(null, "", "/docs/guides#advanced");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(openSlugs()).toEqual(["trial-reel-to-leads"]);
  });

  it("clears filters that hide the linked recipe", async () => {
    await show();
    search("captions");
    select(LEVEL, "Beginner");
    expect(listed()).toEqual(["caption-options"]);
    act(() => {
      window.history.replaceState(null, "", "/docs/guides#weekly-brief");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(openSlugs()).toEqual(["weekly-brief"]);
    expect(listed()).toHaveLength(36);
    expect(searchBox()).toHaveValue("");
  });

  it("keeps the filters when the linked recipe is already listed", async () => {
    await show();
    select(LEVEL, "Advanced");
    act(() => {
      window.history.replaceState(null, "", "/docs/guides#weekly-brief");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(openSlugs()).toEqual(["weekly-brief"]);
    expect(listed()).toHaveLength(12);
  });

  it("ignores an address that names nothing here", async () => {
    await show("#not-a-recipe");
    expect(openSlugs()).toEqual(["caption-options"]);
    expect(listed()).toHaveLength(36);
  });

  it("drops the recipe from the address when a search closes it", async () => {
    await show("#guide-drop-off");
    search("captions");
    expect(window.location.hash).toBe("");
  });
});

describe("bookmarks", () => {
  const mark = (slug: string) => entry(slug).querySelector(".recipe-head .recipe-icon-button") as HTMLButtonElement;

  it("saves a recipe, keeping only its slug in this browser", async () => {
    await show();
    expect(mark("calendar")).toHaveAttribute("aria-pressed", "false");
    expect(mark("calendar")).toHaveAccessibleName("Save recipe — What’s going out this week?");
    fireEvent.click(mark("calendar"));
    expect(mark("calendar")).toHaveAttribute("aria-pressed", "true");
    expect(mark("calendar")).toHaveAccessibleName("Remove from saved recipes — What’s going out this week?");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('["calendar"]');
    expect(document.querySelector(".recipe-notice")).toHaveTextContent("Recipe saved");
    expect(savedButton()).toHaveTextContent("Saved (1)");
    // Saving does not open or close anything.
    expect(openSlugs()).toEqual(["caption-options"]);
  });

  it("shows only saved recipes, and drops one from the view when it is removed", async () => {
    await show();
    fireEvent.click(mark("calendar"));
    fireEvent.click(mark("weekly-brief"));
    fireEvent.click(savedButton());
    expect(savedButton()).toHaveAttribute("aria-pressed", "true");
    expect(listed()).toEqual(["calendar", "weekly-brief"]);
    expect(document.querySelector(".recipe-applied [role=status]")).toHaveTextContent("Saved · 2 recipes");
    expect(openSlugs()).toEqual(["calendar"]);

    fireEvent.click(mark("calendar"));
    expect(listed()).toEqual(["weekly-brief"]);
    expect(openSlugs()).toEqual(["weekly-brief"]);
    expect(document.querySelector(".recipe-notice")).toHaveTextContent("Removed from saved recipes");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('["weekly-brief"]');
  });

  it("explains the empty saved view", async () => {
    await show();
    fireEvent.click(savedButton());
    expect(screen.getByRole("heading", { name: "No saved recipes yet" })).toBeVisible();
    expect(screen.getByText("Use the bookmark next to a recipe to save it here.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "See all recipes" }));
    expect(savedButton()).toHaveAttribute("aria-pressed", "false");
    expect(listed()).toHaveLength(36);
  });

  it("brings back bookmarks saved earlier, ignoring anything that is not a recipe", async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(["four-winners", "gone", 7]));
    await show();
    expect(savedButton()).toHaveTextContent("Saved (1)");
    expect(mark("four-winners")).toHaveAttribute("aria-pressed", "true");
  });

  it("starts clean when what was saved cannot be read", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    await show();
    expect(savedButton()).toHaveTextContent("Saved");
    expect(listed()).toHaveLength(36);
  });

  it("keeps bookmarks for the visit when the browser refuses to store them", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await show();
    fireEvent.click(mark("calendar"));
    expect(document.querySelector(".recipe-notice")).toHaveTextContent("Saved for this session");
    expect(mark("calendar")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(savedButton());
    expect(listed()).toEqual(["calendar"]);
  });
});

describe("making a prompt yours", () => {
  const fields = () => Array.from(dialog().querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".recipe-field"));
  const type = (name: string, value: string) => fireEvent.change(fields().find((field) => field.name === name) as HTMLElement, { target: { value } });
  const update = () => fireEvent.click(within(dialog()).getByRole("button", { name: "Update prompt" }));

  it("gives each blank one labelled field, with the example only as a hint", async () => {
    await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Make it yours" }));
    expect(within(dialog()).getByRole("heading", { name: "Make it yours" })).toBeInTheDocument();
    expect(fields().map((field) => field.name)).toEqual(["what’s in the photo", "readers"]);
    expect(within(dialog()).getByLabelText("What’s in the photo")).toHaveAttribute("placeholder", "e.g. our baker brushing butter on warm rolls");
    for (const field of fields()) expect(field).toHaveValue("");
    expect(fields()[0]).toHaveFocus();
  });

  it("opens on the blank that was pressed, by mouse or keyboard", async () => {
    await show();
    const blanks = promptOf("caption-options").querySelectorAll<HTMLElement>(".recipe-slot");
    expect(blanks[1]).toHaveAttribute("role", "button");
    expect(blanks[1]).toHaveAttribute("tabindex", "0");
    expect(blanks[1]).toHaveAccessibleName("Edit readers");
    fireEvent.click(blanks[1]);
    expect(document.activeElement).toHaveAttribute("name", "readers");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(document.querySelector("dialog[open]")).toBeNull();

    fireEvent.keyDown(blanks[0], { key: "Enter" });
    expect(document.activeElement).toHaveAttribute("name", "what’s in the photo");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    fireEvent.keyDown(blanks[1], { key: " " });
    expect(document.activeElement).toHaveAttribute("name", "readers");
  });

  it("puts the reader's words in the prompt, keeps empty blanks and shows typed text as text", async () => {
    await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Make it yours" }));
    type("readers", "  <img src=x onerror=alert(1)> early risers  ");
    update();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(promptOf("caption-options").textContent).toBe(RECIPE_BY_SLUG.get("caption-options")!.prompt.replace("[readers]", "<img src=x onerror=alert(1)> early risers"));
    expect(promptOf("caption-options").querySelector("img")).toBeNull();
    expect(promptOf("caption-options").textContent).toContain("[what’s in the photo]");
    expect(within(entry("caption-options")).getByRole("button", { name: "Edit details" })).toBeInTheDocument();
    expect(promptOf("caption-options").querySelectorAll(".recipe-slot")[1]).toHaveAccessibleName("Edit readers — <img src=x onerror=alert(1)> early risers");
  });

  it("changes every place a blank repeats", async () => {
    await show("#trial-reel-to-leads");
    fireEvent.click(within(entry("trial-reel-to-leads")).getByRole("button", { name: "Make it yours" }));
    expect(fields().filter((field) => field.name === "word")).toHaveLength(1);
    type("word", "LATTE");
    update();
    const text = promptOf("trial-reel-to-leads").textContent ?? "";
    expect(text.match(/LATTE/g)).toHaveLength(2);
    expect(text).not.toContain("[word]");
    expect(text).toContain("\n\n1. Check for duplicate posts");
  });

  it("remembers what was typed when the form is opened again, and clears it on request", async () => {
    await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Make it yours" }));
    type("readers", "early risers");
    update();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Edit details" }));
    expect(fields().map((field) => field.value)).toEqual(["", "early risers"]);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Clear fields" }));
    expect(fields().map((field) => field.value)).toEqual(["", ""]);
    expect(fields()[0]).toHaveFocus();
    update();
    expect(promptOf("caption-options").textContent).toBe(RECIPE_BY_SLUG.get("caption-options")!.prompt);
    expect(within(entry("caption-options")).getByRole("button", { name: "Make it yours" })).toBeInTheDocument();
  });

  it("changes nothing when the form is closed without updating", async () => {
    await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Make it yours" }));
    type("readers", "early risers");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(promptOf("caption-options").textContent).toBe(RECIPE_BY_SLUG.get("caption-options")!.prompt);
  });

  it("keeps each recipe's details apart, and only in memory", async () => {
    const view = await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Make it yours" }));
    type("readers", "early risers");
    update();
    fireEvent.click(toggleOf("calendar"));
    expect(promptOf("calendar").textContent).toBe(RECIPE_BY_SLUG.get("calendar")!.prompt);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain("early risers");
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain("early risers");
    // A reload starts from the template again.
    view.unmount();
    await show();
    expect(promptOf("caption-options").textContent).toBe(RECIPE_BY_SLUG.get("caption-options")!.prompt);
  });

  it("uses a taller box for a blank that takes a long answer", async () => {
    await show("#schedule-week");
    fireEvent.click(within(entry("schedule-week")).getByRole("button", { name: "Make it yours" }));
    expect(fields().find((field) => field.name === "five captions and any file names")?.tagName).toBe("TEXTAREA");
    expect(fields().find((field) => field.name === "account")?.tagName).toBe("INPUT");
  });
});

describe("the filled-in example", () => {
  it("shows a made-up version, apart from the reader's prompt", async () => {
    await show();
    const recipe = RECIPE_BY_SLUG.get("caption-options")!;
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "See example" }));
    expect(within(dialog()).getByRole("heading", { name: "Filled-in example" })).toBeInTheDocument();
    expect(within(dialog()).getByText("This fictional example won’t be copied into your prompt.")).toBeInTheDocument();
    expect(dialog().querySelector(".recipe-sample")?.textContent).toBe(fillPrompt(recipe, recipe.example));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    // Looking at the example leaves the reader's prompt as it was.
    expect(promptOf("caption-options").textContent).toBe(recipe.prompt);
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Copy prompt" }));
    await act(async () => {});
    expect(copiedText).toEqual([recipe.prompt]);
  });

  it("leads on to the form, which starts empty", async () => {
    await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "See example" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Add my details" }));
    expect(within(dialog()).getByRole("heading", { name: "Make it yours" })).toBeInTheDocument();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    for (const field of Array.from(dialog().querySelectorAll<HTMLInputElement>(".recipe-field"))) expect(field).toHaveValue("");
  });

  it("walks through the guide recipe with a made-up account: the word, the button, the follow check, the email question, then the link", async () => {
    await show("#trial-reel-to-leads");
    fireEvent.click(within(entry("trial-reel-to-leads")).getByRole("button", { name: "See example" }));
    const text = dialog().querySelector(".recipe-sample")?.textContent ?? "";
    const order = ["@maplestreetcoffee", "Comment GUIDE for my free espresso checklist.", "comments just GUIDE", "“Get the guide” button", "reply publicly “Check your DMs”", "check that they follow me", "ask privately for their email and explain it’s for sending a copy of the checklist if requested", "save it in Contacts only", "send https://example.com/espresso in a private message"];
    let from = 0;
    for (const step of order) {
      const at = text.indexOf(step, from);
      expect(at, step).toBeGreaterThan(-1);
      from = at;
    }
  });
});

describe("copying", () => {
  const copyButton = (slug: string) => entry(slug).querySelector(".recipe-tools .lp-lantern") as HTMLButtonElement;

  it("copies the template exactly, line breaks and brackets included, and nothing else", async () => {
    await show("#four-winners");
    fireEvent.click(copyButton("four-winners"));
    await act(async () => {});
    expect(copiedText).toEqual([RECIPE_BY_SLUG.get("four-winners")!.prompt]);
    expect(copiedText[0]).toContain("[profile name]");
    expect(copiedText[0]).toContain("\n4. Check and schedule only the posts I approve.");
    for (const extra of ["Copy prompt", "Make it yours", "What to expect", "Schedule my four best videos", "Maple Street Coffee"]) expect(copiedText[0]).not.toContain(extra);
  });

  it("copies the reader's own details, never the example's", async () => {
    await show();
    fireEvent.click(within(entry("caption-options")).getByRole("button", { name: "Make it yours" }));
    fireEvent.change(dialog().querySelector('[name="readers"]') as HTMLElement, { target: { value: "early risers" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Update prompt" }));
    fireEvent.click(copyButton("caption-options"));
    await act(async () => {});
    expect(copiedText).toEqual(["Write three short captions for a photo of [what’s in the photo]. I’m writing for early risers. Try a question, a tip and a behind-the-scenes detail. Stick to what I’ve told you. Show me the captions here. Don’t save or post them."]);
    expect(copiedText[0]).not.toContain("neighbors looking for breakfast");
  });

  it("says Copied for a moment", async () => {
    vi.useFakeTimers();
    render(<RecipeBook />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5);
    });
    expect(copyButton("caption-options")).toHaveTextContent("Copy prompt");
    fireEvent.click(copyButton("caption-options"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(copyButton("caption-options")).toHaveTextContent("Copied");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(copyButton("caption-options")).toHaveTextContent("Copy prompt");
  });

  it("offers a recipe with no blanks as it is, with only the copy button", async () => {
    await show("#connected-accounts");
    const recipe = entry("connected-accounts");
    expect(within(recipe).getByText("Ready to copy as written")).toBeVisible();
    expect(within(recipe).queryByRole("button", { name: "Make it yours" })).toBeNull();
    expect(within(recipe).queryByRole("button", { name: "See example" })).toBeNull();
    fireEvent.click(copyButton("connected-accounts"));
    await act(async () => {});
    expect(copiedText).toEqual(["List my Post Social accounts."]);
  });

  it("falls back to the browser's own copy when the clipboard is refused", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async () => Promise.reject(new Error("refused"))) } });
    const selections: string[] = [];
    document.execCommand = vi.fn(() => {
      selections.push(window.getSelection()?.toString() ?? "");
      return true;
    });
    await show();
    fireEvent.click(copyButton("caption-options"));
    await act(async () => {});
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    // Only the prompt was selected: no buttons, headings or labels.
    expect(selections).toEqual([RECIPE_BY_SLUG.get("caption-options")!.prompt]);
    expect(copyButton("caption-options")).toHaveTextContent("Copied");
    expect(window.getSelection()?.toString()).toBe("");
  });

  it("selects the prompt and says so when nothing can copy it", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.execCommand = vi.fn(() => false);
    await show();
    fireEvent.click(copyButton("caption-options"));
    await act(async () => {});
    expect(document.querySelector(".recipe-notice")).toHaveTextContent("Text selected. Copy it manually.");
    expect(window.getSelection()?.toString()).toBe(RECIPE_BY_SLUG.get("caption-options")!.prompt);
    expect(copyButton("caption-options")).toHaveTextContent("Copy prompt");
  });
});

describe("how it works", () => {
  it("explains that copying posts nothing, what the labels mean and where to set up", async () => {
    await show();
    const opener = screen.getByRole("button", { name: "How it works" });
    fireEvent.click(opener);
    const help = dialog();
    expect(within(help).getByRole("heading", { name: "How it works" })).toBeInTheDocument();
    expect(help).toHaveTextContent("Copying here won’t post anything.");
    expect(help).toHaveTextContent("“Publishes now” means sending your prompt can make a post public.");
    expect(help).toHaveTextContent("“Review first” asks the assistant to wait for your approval.");
    expect(within(help).getByRole("link", { name: "social account" })).toHaveAttribute("href", "/docs/quickstart");
    expect(within(help).getByRole("link", { name: "your AI assistant" })).toHaveAttribute("href", "/docs/connect");
    fireEvent.click(within(help).getByRole("button", { name: "Got it" }));
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("closes on a press outside the window, not inside it", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "How it works" }));
    const help = dialog();
    help.getBoundingClientRect = () => ({ left: 100, right: 500, top: 100, bottom: 400, x: 100, y: 100, width: 400, height: 300, toJSON: () => ({}) });
    fireEvent.click(help, { clientX: 200, clientY: 200 });
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    fireEvent.click(help, { clientX: 20, clientY: 20 });
    expect(document.querySelector("dialog[open]")).toBeNull();
  });
});

"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { RECIPES, RECIPE_BY_SLUG, RECIPE_GOALS, RECIPE_LEVELS, RECIPE_PLATFORMS, RECIPE_SECTIONS, WALKTHROUGH_ID, fillPrompt, findRecipes, goesLive, promptParts, recipeFields, type Recipe } from "@/lib/recipes";
import { cn } from "@/lib/utils";
import "./recipe-book.css";

// The recipes at /docs/guides: a list to search, filter and bookmark, where one recipe at a time
// is open with its prompt. A reader can fill the prompt's blanks with their own details, look at
// a made-up filled-in example, and copy the prompt. Copying is all this page does: nothing is
// sent to Post Social or to a social network from here.
//
// Every prompt is in the page as it arrives from the server, open or not, so a link to one
// recipe, a search engine and the Markdown version all get the full text.

const ICONS = {
  save: "M6 3h12a1 1 0 0 1 1 1v17l-7-4.6L5 21V4a1 1 0 0 1 1-1Z",
  arrow: "M3 12h17m-7-7 7 7-7 7",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0a7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  filters: "M3 7h9m6 0h3M3 17h3m6 0h9M18 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM12 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  edit: "M15 5l4 4M4 20l5-1L21 7q1-1 0-2l-2-2q-1-1-2 0L5 15Z",
  close: "M5 5l14 14M5 19 19 5",
  check: "M4 13l5 5L20 6",
  copy: "M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM16 5q0-2-2-2H5Q3 3 3 5v9q0 2 2 2",
  photo: "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-5 5 6M11 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  camera: "M4 6h11q1 0 1 1v10q0 1-1 1H4q-2 0-2-2V8q0-2 2-2ZM16 10l6-4v12l-6-4",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M7 3v4M17 3v4M7 14h.2m4.6 0h.2m4.6 0h.2M7 17h.2m4.6 0h.2",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2c0-6 16-6 16 0v2",
  upload: "M5 15v4q0 2 2 2h10q2 0 2-2v-4M12 15V3m5 5-5-5-5 5",
  send: "M2 10 22 2l-8 20-3-9-9-3ZM11 13 22 2",
  message: "M4 4h16q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 1-2ZM8 9h9M8 13h5",
  graph: "M3 3v17q0 1 1 1h17M8 16v-4m5 4V6m5 10V9",
  troubleshoot: "M20 7a9 9 0 1 0 1 7M20 2v6h-6M9 12l2 2 4-4",
  circle: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM8 12l3 3 5-6",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2",
  layers: "M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  bolt: "M14 2 4 14h7l-1 8 10-12h-7Z",
  right: "M9 5l7 7-7 7",
} as const;

type IconName = keyof typeof ICONS;

function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" className={cn("recipe-glyph", className)} viewBox="0 0 24 24">
      <path d={ICONS[name]} />
    </svg>
  );
}

// The small picture beside a recipe: its own where one fits, otherwise its goal's.
const ICON_BY_SLUG: Record<string, IconName> = {
  "connected-accounts": "user",
  "upload-video": "upload",
  "caption-options": "photo",
  carousel: "layers",
  "trial-reel": "camera",
  calendar: "calendar",
  "schedule-photo": "clock",
  "move-post": "clock",
  "one-video-three-platforms": "layers",
  "did-it-post": "circle",
  "check-post": "circle",
  "one-launch": "send",
  "comment-to-dm": "message",
  "swap-cover": "photo",
};
const ICON_BY_GOAL: Record<string, IconName> = { "Get started": "user", Media: "camera", Create: "edit", Schedule: "calendar", Inbox: "message", Troubleshoot: "troubleshoot", Analyze: "graph", Automate: "bolt", Publish: "send" };
const recipeIcon = (recipe: Recipe): IconName => ICON_BY_SLUG[recipe.slug] ?? ICON_BY_GOAL[recipe.goal] ?? "edit";

// Only the slugs of bookmarked recipes are kept, in this browser.
const STORAGE_KEY = "post-social.recipe-book.v1";

type Filters = { query: string; level: string; platform: string; goal: string; onlySaved: boolean };
const NO_FILTERS: Filters = { query: "", level: "", platform: "", goal: "", onlySaved: false };
type Details = Record<string, string>;

const matching = (filters: Filters, saved: ReadonlySet<string>) => findRecipes({ query: filters.query, level: filters.level, platform: filters.platform, goal: filters.goal, saved: filters.onlySaved ? saved : undefined });
const sectionOf = (id: string) => RECIPE_SECTIONS.find((section) => section.id === id);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function setHash(id: string) {
  try {
    window.history.replaceState(window.history.state, "", window.location.href.split("#")[0] + (id ? `#${id}` : ""));
  } catch {
    // The address bar is a convenience; the page works without it.
  }
}

function selectText(element: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

// A modal window. The browser's own <dialog> keeps the keyboard inside it, closes on Escape and
// hands focus back to whatever opened it.
function Dialog({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="recipe-dialog"
      aria-label={label}
      onClose={onClose}
      onClick={(event) => {
        // A press on the dimmed page behind the window closes it.
        const dialog = ref.current;
        if (!dialog || event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
      }}
    >
      {children}
    </dialog>
  );
}

// The heading has no id on purpose: the docs' "On this page" list is made of headings with one.
function DialogTitle({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="recipe-dialog-row recipe-dialog-title">
      <h2>{children}</h2>
      <button type="button" className="recipe-icon-button" aria-label="Close" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}

export function RecipeBook() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  // The one open recipe. The first is open to begin with, so a new reader can try it at once.
  const [open, setOpen] = useState(RECIPES[0].slug);
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set());
  // What the reader typed for each recipe's blanks. Kept in memory only: gone on reload.
  const [details, setDetails] = useState<Record<string, Details>>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [sample, setSample] = useState<Recipe | null>(null);
  const [editing, setEditing] = useState<{ recipe: Recipe; field?: string; turn: number } | null>(null);
  const [copied, setCopied] = useState("");
  const [notice, setNotice] = useState("");

  const search = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const storageWorks = useRef(true);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Where to bring the page after the next draw: a section or recipe to scroll to, or the recipe
  // just opened, which is scrolled to only if opening it moved it out of easy view.
  const settle = useRef<{ id: string; from?: number } | null>(null);

  const visible = useMemo(() => matching(filters, saved), [filters, saved]);
  const shown = useMemo(() => new Set(visible.map((recipe) => recipe.slug)), [visible]);
  const narrowed = Boolean(filters.query || filters.level || filters.platform || filters.goal || filters.onlySaved);
  const sections = RECIPE_SECTIONS.filter((section) => (section.level ? visible.some((recipe) => recipe.level === section.level) : !narrowed));
  const chosen = [filters.level, filters.platform, filters.goal].filter(Boolean).length;

  // Handlers on the window read the newest state through this.
  const now = useRef({ filters, saved, open, filtersOpen });
  useEffect(() => {
    now.current = { filters, saved, open, filtersOpen };
  });

  const say = useCallback((text: string) => {
    clearTimeout(noticeTimer.current);
    setNotice(text);
    noticeTimer.current = setTimeout(() => setNotice(""), 2600);
  }, []);

  // Shows the list for these filters. The open recipe stays open if it is still listed;
  // otherwise the first one listed opens.
  const show = useCallback((next: Filters, keep: string, bookmarks: ReadonlySet<string> = now.current.saved) => {
    const list = matching(next, bookmarks);
    const opened = keep && list.some((recipe) => recipe.slug === keep) ? keep : (list[0]?.slug ?? "");
    setFilters(next);
    setOpen(opened);
    const was = now.current.open;
    if (was && was !== opened && window.location.hash === `#${was}`) setHash("");
  }, []);

  const change = (patch: Partial<Filters>) => {
    setHash("");
    show({ ...filters, ...patch }, "");
  };

  const reset = useCallback(() => {
    show(NO_FILTERS, "");
    setHash("");
  }, [show]);

  // Opens what the address names: /docs/guides#slug for one recipe, or #beginner for a level.
  // If filters are hiding it, they are cleared first.
  const go = useCallback(
    (id: string) => {
      const { filters: current, saved: bookmarks } = now.current;
      const list = matching(current, bookmarks);
      const recipe = RECIPE_BY_SLUG.get(id);
      const section = sectionOf(id);
      if (recipe) {
        if (!list.includes(recipe)) setFilters(NO_FILTERS);
        setOpen(recipe.slug);
      } else if (section) {
        const isFiltered = Boolean(current.query || current.level || current.platform || current.goal || current.onlySaved);
        const hidden = section.level ? !list.some((entry) => entry.level === section.level) : isFiltered;
        const inView = hidden ? RECIPES : list;
        if (hidden) setFilters(NO_FILTERS);
        const first = inView.find((entry) => entry.level === section.level);
        if (first) setOpen(first.slug);
      } else return;
      setHash(id);
      settle.current = { id };
    },
    [],
  );

  // Bookmarks saved earlier in this browser, and the recipe or section the address names.
  useEffect(() => {
    let stored: ReadonlySet<string> = new Set();
    try {
      const slugs: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(slugs)) stored = new Set(RECIPES.filter((recipe) => slugs.includes(recipe.slug)).map((recipe) => recipe.slug));
    } catch {
      storageWorks.current = false;
    }
    const start = setTimeout(() => {
      if (stored.size) setSaved(stored);
      if (window.location.hash) go(decodeURIComponent(window.location.hash.slice(1)));
    }, 0);
    const onHash = () => go(decodeURIComponent(window.location.hash.slice(1)));
    window.addEventListener("hashchange", onHash);
    return () => {
      clearTimeout(start);
      window.removeEventListener("hashchange", onHash);
    };
  }, [go]);

  // "/" jumps to the search box; Escape and a press elsewhere close the filters.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const target = event.target as HTMLElement | null;
      if (event.key === "Escape" && now.current.filtersOpen) {
        setFiltersOpen(false);
        filterButton.current?.focus();
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !target?.closest("input, textarea, select, [contenteditable]")) {
        event.preventDefault();
        search.current?.focus();
      }
    };
    const onPress = (event: MouseEvent) => {
      if (controls.current && !controls.current.contains(event.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onPress);
    };
  }, []);

  useEffect(
    () => () => {
      clearTimeout(noticeTimer.current);
      clearTimeout(copiedTimer.current);
    },
    [],
  );

  // After a draw, bring the page to where the reader asked to be.
  useLayoutEffect(() => {
    const target = settle.current;
    if (!target) return;
    settle.current = null;
    const element = document.getElementById(target.id);
    if (!element) return;
    if (target.from !== undefined) {
      const top = element.getBoundingClientRect().top;
      if (top >= 64 && top <= window.innerHeight * 0.53 && Math.abs(top - target.from) <= 90) return;
    }
    element.scrollIntoView({ block: "start", behavior: "instant" });
  });

  function toggle(recipe: Recipe) {
    if (open === recipe.slug) {
      setOpen("");
      setHash("");
      return;
    }
    settle.current = { id: recipe.slug, from: document.getElementById(recipe.slug)?.getBoundingClientRect().top ?? 0 };
    setOpen(recipe.slug);
    setHash(recipe.slug);
  }

  function bookmark(recipe: Recipe) {
    const next = new Set(saved);
    const adding = !next.has(recipe.slug);
    if (adding) next.add(recipe.slug);
    else next.delete(recipe.slug);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      storageWorks.current = false;
    }
    setSaved(next);
    say(adding ? (storageWorks.current ? "Recipe saved" : "Saved for this session") : "Removed from saved recipes");
    if (filters.onlySaved && !adding) show(filters, open, next);
  }

  async function copy(recipe: Recipe) {
    const text = fillPrompt(recipe, details[recipe.slug]);
    const shownText = document.getElementById(`prompt-${recipe.slug}`);
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      // No clipboard access (an older browser, or a page that isn't allowed): select the prompt
      // and ask the browser to copy the selection instead.
      try {
        if (shownText) {
          selectText(shownText);
          done = document.execCommand("copy");
          if (done) window.getSelection()?.removeAllRanges();
        }
      } catch {
        done = false;
      }
    }
    if (done) {
      clearTimeout(copiedTimer.current);
      setCopied(recipe.slug);
      copiedTimer.current = setTimeout(() => setCopied(""), 1900);
    } else {
      // Leave the prompt selected, so one keystroke copies it.
      if (shownText) selectText(shownText);
      say("Text selected. Copy it manually.");
    }
  }

  const edit = (recipe: Recipe, field?: string) => setEditing((last) => ({ recipe, field, turn: (last?.turn ?? 0) + 1 }));

  // Put the cursor in the blank the reader pressed, or the first one.
  useEffect(() => {
    if (!editing) return;
    const fields = Array.from(form.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".recipe-field") ?? []);
    (fields.find((field) => field.name === editing.field) ?? fields[0])?.focus();
  }, [editing]);

  function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const values: Details = {};
    for (const field of Array.from(event.currentTarget.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".recipe-field"))) {
      if (field.value.trim()) values[field.name] = field.value.trim();
    }
    setDetails((all) => ({ ...all, [editing.recipe.slug]: values }));
    setEditing(null);
  }

  function clearFields() {
    const fields = Array.from(form.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".recipe-field") ?? []);
    for (const field of fields) field.value = "";
    fields[0]?.focus();
  }

  const count = [filters.onlySaved ? "Saved" : "", filters.level, filters.platform, filters.goal, `${visible.length} ${visible.length === 1 ? "recipe" : "recipes"}`].filter(Boolean).join(" · ");
  const nothingSaved = filters.onlySaved && !saved.size;

  return (
    <div className="recipe-book">
      <p className="recipe-intro">
        Choose from {RECIPES.length} prompts for ChatGPT or Claude. Select the words in brackets to add your details, then copy the prompt into your chat.{" "}
        <button type="button" className="recipe-link" onClick={() => setHelp(true)}>
          How it works
        </button>
      </p>

      <div className="recipe-controls" ref={controls}>
        <label className="recipe-find">
          <Icon name="search" />
          <input ref={search} type="search" aria-label="Search recipes" placeholder="Search recipes" autoComplete="off" value={filters.query} onChange={(event) => change({ query: event.target.value })} />
          <kbd>/</kbd>
        </label>
        <button ref={filterButton} type="button" className={cn("recipe-button", chosen > 0 && "is-on")} aria-expanded={filtersOpen} aria-controls="recipe-filters" onClick={() => setFiltersOpen((isOpen) => !isOpen)}>
          <Icon name="filters" />
          <span>{chosen ? `Filters (${chosen})` : "Filters"}</span>
        </button>
        <button type="button" className="recipe-button" aria-pressed={filters.onlySaved} aria-label="Saved recipes" onClick={() => show({ ...filters, onlySaved: !filters.onlySaved }, open)}>
          <Icon name="save" />
          <span>{saved.size ? `Saved (${saved.size})` : "Saved"}</span>
        </button>
        <div id="recipe-filters" className="recipe-filters" hidden={!filtersOpen}>
          <label>
            <span>Level</span>
            <select value={filters.level} onChange={(event) => change({ level: event.target.value })}>
              <option value="">All levels</option>
              {RECIPE_LEVELS.map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Platform</span>
            <select value={filters.platform} onChange={(event) => change({ platform: event.target.value })}>
              <option value="">All platforms</option>
              {RECIPE_PLATFORMS.map((platform) => (
                <option key={platform}>{platform}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Goal</span>
            <select value={filters.goal} onChange={(event) => change({ goal: event.target.value })}>
              <option value="">All goals</option>
              {RECIPE_GOALS.map((goal) => (
                <option key={goal}>{goal}</option>
              ))}
            </select>
          </label>
          <div className="recipe-row">
            <button type="button" className="recipe-link" onClick={() => show({ ...filters, level: "", platform: "", goal: "" }, open)}>
              Reset filters
            </button>
            <button
              type="button"
              className="recipe-button lp-lantern"
              onClick={() => {
                setFiltersOpen(false);
                filterButton.current?.focus();
              }}
            >
              Done
            </button>
          </div>
        </div>
      </div>

      <div className="recipe-applied" hidden={!narrowed}>
        <span role="status">{narrowed ? count : ""}</span>
        <button
          type="button"
          className="recipe-link"
          onClick={() => {
            reset();
            search.current?.focus();
          }}
        >
          Clear all
        </button>
      </div>

      <nav className="recipe-jumps" aria-label="Jump to a section" hidden={sections.length < 2}>
        {RECIPE_SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`} hidden={!sections.includes(section)}>
            {section.title}
          </a>
        ))}
      </nav>

      <div>
        {RECIPE_SECTIONS.filter((section) => section.level).map((section) => {
          const listed = visible.filter((recipe) => recipe.level === section.level);
          return (
            <section key={section.id} id={section.id} className="recipe-section" hidden={!listed.length}>
              <div className="recipe-group">
                <h2>{section.title}</h2>
                <span>{listed.length}</span>
              </div>
              {RECIPES.filter((recipe) => recipe.level === section.level).map((recipe) => {
                const isOpen = open === recipe.slug;
                const isSaved = saved.has(recipe.slug);
                const mine = details[recipe.slug] ?? {};
                const fields = recipeFields(recipe);
                const markLabel = isSaved ? "Remove from saved recipes" : "Save recipe";
                return (
                  <article key={recipe.slug} id={recipe.slug} className={cn("recipe-entry", isOpen && "is-open")} hidden={!shown.has(recipe.slug)}>
                    <div className="recipe-head">
                      <button type="button" className="recipe-toggle" aria-expanded={isOpen} aria-controls={`recipe-${recipe.slug}`} onClick={() => toggle(recipe)}>
                        <Icon name={recipeIcon(recipe)} />
                        <span className="recipe-names">
                          <strong>{recipe.title}</strong>{" "}
                          <span className="recipe-meta">
                            <span>{recipe.platforms.join(", ")}</span> <span className="recipe-dot">·</span> <span className={goesLive(recipe.action) ? "recipe-live" : undefined}>{recipe.action}</span>
                          </span>
                        </span>
                        <Icon name="right" className="recipe-chevron" />
                      </button>
                      <button type="button" className="recipe-icon-button" aria-pressed={isSaved} title={markLabel} aria-label={`${markLabel} — ${recipe.title}`} onClick={() => bookmark(recipe)}>
                        <Icon name="save" />
                      </button>
                    </div>
                    <div className="recipe-body" id={`recipe-${recipe.slug}`} hidden={!isOpen}>
                      <p className="recipe-needs">{recipe.needs}</p>
                      <div className="recipe-inset">
                        <div className="recipe-prompt" id={`prompt-${recipe.slug}`}>
                          {promptParts(recipe).map((part, index) =>
                            "text" in part ? (
                              part.text
                            ) : (
                              <span
                                key={index}
                                role="button"
                                tabIndex={0}
                                className="recipe-slot"
                                title={`Edit ${part.field}`}
                                aria-label={`Edit ${part.field}${mine[part.field] ? ` — ${mine[part.field]}` : ""}`}
                                onClick={() => edit(recipe, part.field)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    edit(recipe, part.field);
                                  }
                                }}
                              >
                                {mine[part.field] || `[${part.field}]`}
                              </span>
                            ),
                          )}
                        </div>
                        <div className="recipe-tools">
                          <div className="recipe-row">
                            {fields.length ? (
                              <>
                                <button type="button" className="recipe-plain" onClick={() => edit(recipe)}>
                                  <Icon name="edit" />
                                  {Object.keys(mine).length ? "Edit details" : "Make it yours"}
                                </button>
                                <button type="button" className="recipe-plain" onClick={() => setSample(recipe)}>
                                  See example
                                </button>
                              </>
                            ) : (
                              <span className="recipe-ready">Ready to copy as written</span>
                            )}
                          </div>
                          <button type="button" className="recipe-button lp-lantern" aria-live="polite" onClick={() => copy(recipe)}>
                            <Icon name={copied === recipe.slug ? "check" : "copy"} />
                            {copied === recipe.slug ? "Copied" : "Copy prompt"}
                          </button>
                        </div>
                      </div>
                      <p className="recipe-expect">
                        <b>What to expect</b> {recipe.expect}
                      </p>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>

      <div className="recipe-empty" hidden={visible.length > 0}>
        <h3>{nothingSaved ? "No saved recipes yet" : "No recipes found"}</h3>
        <p>{nothingSaved ? "Use the bookmark next to a recipe to save it here." : "Try a shorter search or clear the filters."}</p>
        <button
          type="button"
          className="recipe-link"
          onClick={() => {
            reset();
            search.current?.focus();
          }}
        >
          See all recipes
        </button>
      </div>

      <section id={WALKTHROUGH_ID} className="recipe-section recipe-walkthrough" hidden={narrowed}>
        <h2>Reel walkthrough</h2>
        <p>Want to give people a guide when they comment on Instagram? Start at the step you need.</p>
        <ol>
          <li>
            <a href="#trial-reel">Test a Reel with new viewers</a>
          </li>
          <li>
            <a href="#comment-to-dm">Send the guide when someone comments</a>
          </li>
          <li>
            <a href="#guide-drop-off">See how many people got the guide</a>
          </li>
          <li>
            <a href="#four-winners">Schedule your strongest videos on other platforms</a>
          </li>
        </ol>
        <p>
          If you’re starting from scratch, you can <a href="#trial-reel-to-leads">publish and set up replies together</a> instead of doing the first two steps separately.
        </p>
      </section>

      <Dialog open={help} onClose={() => setHelp(false)} label="How it works">
        <DialogTitle onClose={() => setHelp(false)}>
          How it works
        </DialogTitle>
        <ol>
          <li>
            Connect a <Link href="/docs/quickstart">social account</Link> and <Link href="/docs/connect">your AI assistant</Link> to Post Social. You can try writing captions without connecting anything.
          </li>
          <li>Pick a recipe. Select an underlined phrase to add your own details, or copy the prompt and replace the words in brackets later.</li>
          <li>Paste it into ChatGPT or Claude. Check the account, audience and timing before you send.</li>
        </ol>
        <p>Copying here won’t post anything. “Publishes now” means sending your prompt can make a post public. “Review first” asks the assistant to wait for your approval.</p>
        <button type="button" className="recipe-button lp-lantern" onClick={() => setHelp(false)}>
          Got it
        </button>
      </Dialog>

      <Dialog open={Boolean(sample)} onClose={() => setSample(null)} label="Filled-in example">
        {sample && (
          <>
            <DialogTitle onClose={() => setSample(null)}>
              Filled-in example
            </DialogTitle>
            <p>This fictional example won’t be copied into your prompt.</p>
            <div className="recipe-prompt recipe-inset recipe-sample">{fillPrompt(sample, sample.example)}</div>
            <button
              type="button"
              className="recipe-button lp-lantern"
              onClick={() => {
                const recipe = sample;
                setSample(null);
                edit(recipe);
              }}
            >
              Add my details
            </button>
          </>
        )}
      </Dialog>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} label="Make it yours">
        {editing && (
          <form ref={form} key={`${editing.recipe.slug}-${editing.turn}`} autoComplete="off" onSubmit={saveDetails}>
            <DialogTitle onClose={() => setEditing(null)}>
              Make it yours
            </DialogTitle>
            <p>Fill in any details you know. Leave a field blank to keep its brackets. Your answers stay in this tab until you reload.</p>
            <div>
              {recipeFields(editing.recipe).map((field) => {
                const hint = editing.recipe.example[field] ?? "";
                const value = details[editing.recipe.slug]?.[field] ?? "";
                return (
                  <label key={field}>
                    <span>{capital(field)}</span>
                    {hint.length > 60 ? <textarea className="recipe-field" name={field} rows={3} defaultValue={value} placeholder={`e.g. ${hint}`} /> : <input className="recipe-field" name={field} defaultValue={value} placeholder={`e.g. ${hint}`} />}
                  </label>
                );
              })}
            </div>
            <div className="recipe-dialog-row recipe-dialog-actions">
              <button type="button" className="recipe-link" onClick={clearFields}>
                Clear fields
              </button>
              <button type="submit" className="recipe-button lp-lantern">
                Update prompt <Icon name="arrow" />
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <div className="recipe-notice" role="status">
        {notice}
      </div>
    </div>
  );
}

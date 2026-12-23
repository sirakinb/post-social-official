import { cn } from "@/lib/utils";

// Each scheduler's own mark, taken from its site. Shown beside the name on the comparison and
// alternatives pages, so the picture is decoration and the name stays the label.
const LOGOS = {
  "Post Social": "/post-social-icon.svg",
  Postiz: "/icons/schedulers/postiz.svg",
  Buffer: "/icons/schedulers/buffer.png",
  Zernio: "/icons/schedulers/zernio.png",
  Metricool: "/icons/schedulers/metricool.png",
  Mixpost: "/icons/schedulers/mixpost.svg",
  Later: "/icons/schedulers/later.png",
  Hootsuite: "/icons/schedulers/hootsuite.png",
  ManyChat: "/icons/schedulers/manychat.png",
  Blotato: "/icons/schedulers/blotato.png",
  Publer: "/icons/schedulers/publer.png",
  LinkDM: "/icons/schedulers/linkdm.png",
  CreatorFlow: "/icons/schedulers/creatorflow.png",
  "Inrō": "/icons/schedulers/inro.png",
  Chatfuel: "/icons/schedulers/chatfuel.png",
} as const;

export type Scheduler = keyof typeof LOGOS;

export function SchedulerLogo({ name, className }: { name: Scheduler; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static logo
    <img
      src={LOGOS[name]}
      alt=""
      aria-hidden="true"
      data-logo={name}
      // Post Social's mark is a dark tile, so it gets an outline to stand out on the dark page.
      className={cn("inline-block size-7 shrink-0 rounded-[7px] object-contain", name === "Post Social" && "ring-1 ring-white/25", className)}
    />
  );
}

// A row of marks: one for an alternatives page, two for a comparison.
export function SchedulerLogos({ names, className }: { names: readonly Scheduler[]; className?: string }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      {names.map((name) => <SchedulerLogo key={name} name={name} className={className} />)}
    </span>
  );
}

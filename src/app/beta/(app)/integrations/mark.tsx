import type { IntegrationRow } from "./types";

// Each tool's own logo, so the page reads at a glance. (A webhook connected before they
// were taken off this page has none.)
const LOGOS: Partial<Record<IntegrationRow["kind"], { src: string; name: string }>> = {
  beehiiv: { src: "/icons/integrations/beehiiv.png", name: "beehiiv" },
  mailchimp: { src: "/icons/integrations/mailchimp.svg", name: "Mailchimp" },
};

export function IntegrationMark({ kind, size = 28 }: { kind: IntegrationRow["kind"]; size?: number }) {
  const logo = LOGOS[kind];
  if (!logo) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a tiny static logo; next/image adds nothing here
  return <img src={logo.src} alt={`${logo.name} logo`} width={size} height={size} className="flex-none rounded-full" />;
}

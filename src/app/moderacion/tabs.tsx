import Link from "next/link";

const TABS = [["/moderacion", "Por revisar"], ["/moderacion/perfumes", "Agregar perfumes"]] as const;

export function ModerationTabs({ current }: { current: (typeof TABS)[number][0] }) {
  return (
    <nav className="segmented" aria-label="Moderación">
      {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}

import { Blocks, Code2, Network, Users, type LucideIcon } from "lucide-react";
import type { SessionKind } from "../../entities/coding";

const ICONS: Record<SessionKind, LucideIcon> = {
  "system-design": Network,
  coding: Code2,
  "low-level-design": Blocks,
  leadership: Users,
};

/** The kind of interview as a white icon on a tile of its colour, which comes from the nearest `data-kind`. */
export function KindIcon({ kind }: { kind: SessionKind }) {
  const Icon = ICONS[kind];
  return (
    <span className="kind-icon" aria-hidden="true">
      <Icon />
    </span>
  );
}

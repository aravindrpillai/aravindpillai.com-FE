import { Link } from "react-router-dom";
import { Landmark, MapPin, Tag as TagIcon, User, Users, type LucideIcon } from "lucide-react";
import type { Tags } from "@/lib/chronicleApi";

export const TAG_GROUPS: { id: keyof Tags; label: string; icon: LucideIcon }[] = [
  { id: "people", label: "People", icon: User },
  { id: "places", label: "Places", icon: MapPin },
  { id: "organisations", label: "Parties & organisations", icon: Landmark },
  { id: "communities", label: "Communities", icon: Users },
  { id: "other", label: "Other", icon: TagIcon },
];

export function hasTags(tags?: Tags): boolean {
  return !!tags && TAG_GROUPS.some((g) => tags[g.id]?.length);
}

/** Tags by type: people, places, organisations, communities (and topics). Each opens everything tagged with it. */
export default function TagGroups({ tags, topics = [] }: { tags?: Tags; topics?: string[] }) {
  if (!hasTags(tags) && !topics.length) return null;
  return (
    <div className="space-y-4">
      {TAG_GROUPS.map(({ id, label, icon: Icon }) => !!tags?.[id]?.length && (
        <div key={id}>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Icon className="h-3.5 w-3.5" /> {label}
          </p>
          <div className="flex flex-wrap gap-2">
            {tags[id].map((t) => (
              <Link key={t.id} to={`/chronicle/entity/${t.id}`} title={t.description || t.kind}
                    className={`rounded-full border px-3 py-1 text-xs hover:border-primary hover:text-primary ${
                      t.match ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border"}`}>
                {t.name}
              </Link>
            ))}
          </div>
        </div>
      ))}
      {!!topics.length && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <TagIcon className="h-3.5 w-3.5" /> Topics
          </p>
          <div className="flex flex-wrap gap-2">
            {topics.map((t) => (
              <Link key={t} to={`/chronicle/search?q=${encodeURIComponent(t)}`}
                    className="rounded-full bg-muted px-3 py-1 text-xs hover:text-primary">{t}</Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

import { Link } from "react-router-dom";
import { FileText, Film, Image as ImageIcon, Link2, Mic, StickyNote, type LucideIcon } from "lucide-react";
import type { ItemCard, ItemKind } from "@/lib/chronicleApi";
import { KIND_LABEL, domainOf, formatDate } from "../format";

export const KIND_ICON: Record<ItemKind, LucideIcon> = {
  text: StickyNote, url: Link2, image: ImageIcon, pdf: FileText, document: FileText, video: Film, audio: Mic,
};

/** One search result, Google style: source line, title, date + snippet. */
export default function ItemResult({ item }: { item: ItemCard }) {
  const Icon = KIND_ICON[item.kind] ?? FileText;
  const source = item.publisher || domainOf(item.source_url) || KIND_LABEL[item.kind];
  const date = item.content_date_text || (item.content_date ? formatDate(item.content_date) : "");
  return (
    <div className="flex gap-4 py-4">
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted">
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span className="truncate">{source}</span>
          <span>·</span>
          <span>{KIND_LABEL[item.kind]}</span>
        </div>
        <Link to={`/chronicle/item/${item.id}`} className="text-lg font-medium leading-snug text-primary hover:underline">
          {item.title}
        </Link>
        <p className="mt-1 line-clamp-3 text-sm leading-6 text-muted-foreground">
          {date && <span className="font-medium text-foreground/70">{date} — </span>}
          {item.snippet || item.summary}
        </p>
      </div>
      {item.thumb && <img src={item.thumb} alt="" className="hidden h-24 w-24 shrink-0 rounded-lg object-cover sm:block" />}
    </div>
  );
}

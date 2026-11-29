import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link } from "react-router-dom";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface CiteTarget {
  label: string; // shown in the tooltip
  href: string; // "#src-S3" or a route
}

/**
 * Markdown with citations. [S3] (dossier sources) and [3] (answer excerpts) become small superscript links;
 * `resolve` maps the citation key ("S3" / "3") to where it points. Raw HTML is never rendered.
 */
function CitedImpl({ text, resolve, className = "" }: { text: string; resolve: (key: string) => CiteTarget | null; className?: string }) {
  const prepared = (text || "").replace(/\[(S?\d+)\](?!\()/g, (_m, key) => `[${key}](cite:${key})`);
  return (
    <div className={`prose prose-neutral dark:prose-invert max-w-none prose-p:leading-7 prose-headings:font-semibold prose-a:text-primary ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => url}
        components={{
          a: ({ node: _n, href = "", children, ...props }) => {
            if (href.startsWith("cite:")) {
              const key = href.slice(5);
              const target = resolve(key);
              if (!target) return null;
              const cls = "mx-0.5 align-super text-[0.7em] font-semibold text-primary no-underline hover:underline";
              return (
                <Tooltip>
                  <TooltipTrigger asChild>
                    {target.href.startsWith("/") ? (
                      <Link to={target.href} className={cls}>{key.replace(/^S/, "")}</Link>
                    ) : (
                      <a href={target.href} className={cls}>{key.replace(/^S/, "")}</a>
                    )}
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">{target.label}</TooltipContent>
                </Tooltip>
              );
            }
            const safe = /^(https?:|mailto:|#|\/)/i.test(href) ? href : "#";
            return (
              <a {...props} href={safe} target={safe.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
    </div>
  );
}

export const Cited = memo(CitedImpl);

/** Small inline list of source refs for structured rows (timeline, people, ...). */
export function RefList({ refs, resolve }: { refs: string[]; resolve: (key: string) => CiteTarget | null }) {
  const valid = refs.map((r) => [r, resolve(r)] as const).filter(([, t]) => t);
  if (!valid.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-0.5 align-super text-[0.7em]">
      {valid.map(([r, t]) => (
        <Tooltip key={r}>
          <TooltipTrigger asChild>
            <a href={t!.href} className="font-semibold text-primary hover:underline">
              [{r.replace(/^S/, "")}]
            </a>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">{t!.label}</TooltipContent>
        </Tooltip>
      ))}
    </span>
  );
}

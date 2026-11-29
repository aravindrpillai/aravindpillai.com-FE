/**
 * The access page frame shared by Stocks, Fact Check and the playground apps: a context panel (what the app does)
 * beside the sign-in card. Two columns on large screens, stacked (sign-in first) on phones.
 *
 * Styling uses theme tokens only, so each app's own theme (e.g. .stocks-theme) colours it.
 */
import type { ReactNode } from "react";
import { Clock, MessageCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AccessFeature {
  icon: LucideIcon;
  title: string;
  text: string;
}

interface Props {
  icon: LucideIcon;
  name: string;
  eyebrow?: string;
  headline: string;
  description: string;
  features: AccessFeature[];
  /** Show the "30 minutes a day / talk to the admin" note (Google sign-in apps). */
  showPolicy?: boolean;
  /** Content above the card's heading, e.g. a back link. */
  top?: ReactNode;
  cardTitle?: string;
  cardSubtitle?: string;
  children: ReactNode;
  className?: string;
}

export function AccessPolicy({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-xl border border-border bg-muted/40 p-4 text-left", className)}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Clock className="h-4 w-4" />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-medium text-foreground">30 minutes a day, free</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Sign in with any Google account. Your time is shared across Stocks, Fact Check, Exam Prep, FinanceAI and File Analyser, and resets
            every day.
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-start gap-3 border-t border-border pt-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <MessageCircle className="h-4 w-4" />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-medium text-foreground">Need more time?</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Talk to the admin to raise your daily limit or get longer access.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function AccessLayout({
  icon: Icon,
  name,
  eyebrow,
  headline,
  description,
  features,
  showPolicy = true,
  top,
  cardTitle = "Sign in to continue",
  cardSubtitle,
  children,
  className,
}: Props) {
  return (
    <div className={cn("w-full", className)}>
      {top && <div className="mx-auto mb-4 max-w-5xl">{top}</div>}
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-3xl border border-border bg-card text-left shadow-soft lg:grid-cols-[1.15fr_1fr]">
        {/* Context */}
        <aside className="relative order-2 overflow-hidden border-t border-border bg-primary/[0.04] p-6 sm:p-10 lg:order-1 lg:border-r lg:border-t-0">
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-primary/5 blur-3xl" />

          <div className="relative">
            <div className="hidden items-center gap-3 lg:flex">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <Icon className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <div className="text-base font-semibold tracking-tight text-foreground">{name}</div>
                {eyebrow && <div className="text-xs text-muted-foreground">{eyebrow}</div>}
              </div>
            </div>

            <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl lg:mt-8 lg:text-3xl">
              {headline}
            </h2>
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-[15px]">{description}</p>

            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:mt-8 lg:grid-cols-1 lg:gap-5">
              {features.map(({ icon: FIcon, title, text }) => (
                <li key={title} className="flex gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-primary shadow-sm">
                    <FIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Sign-in */}
        <section className="order-1 flex flex-col justify-center p-6 sm:p-10 lg:order-2">
          <div className="mx-auto w-full max-w-sm">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <Icon className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <div className="text-base font-semibold tracking-tight text-foreground">{name}</div>
                {eyebrow && <div className="text-xs text-muted-foreground">{eyebrow}</div>}
              </div>
            </div>

            <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">{cardTitle}</h1>
            {cardSubtitle && <p className="mt-1 text-sm text-muted-foreground">{cardSubtitle}</p>}

            <div className="mt-6">{children}</div>

            {showPolicy && <AccessPolicy className="mt-6" />}
          </div>
        </section>
      </div>
    </div>
  );
}

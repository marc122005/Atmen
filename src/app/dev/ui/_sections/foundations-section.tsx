import { BrandLogo } from "~/components/brand/brand-logo";

import { Section } from "./section";

const SWATCHES = [
  { name: "Emerald", className: "bg-emerald" },
  { name: "Emerald hover", className: "bg-primary-hover" },
  { name: "Sage", className: "bg-sage" },
  { name: "Mint", className: "bg-mint" },
  { name: "Cream", className: "bg-cream" },
  { name: "Sand", className: "bg-sand" },
  { name: "Terracotta", className: "bg-terracotta" },
  { name: "Terracotta text", className: "bg-destructive" },
  { name: "Terracotta soft", className: "bg-destructive-soft" },
  { name: "Amber soft", className: "bg-warning" },
  { name: "Amber text", className: "bg-warning-foreground" },
  { name: "AI card", className: "bg-ai" },
  { name: "Ink", className: "bg-ink" },
  { name: "Muted ink", className: "bg-muted-foreground" },
  { name: "Border", className: "bg-border" },
  { name: "Admin surface", className: "bg-admin-surface" },
];

export function FoundationsSection() {
  return (
    <>
      <Section title="Logo">
        <div className="flex flex-wrap gap-4">
          <div className="rounded-xl border bg-card p-6">
            <BrandLogo />
          </div>
          <div className="rounded-xl bg-admin p-6">
            <BrandLogo tone="inverse" />
          </div>
        </div>
      </Section>

      <Section title="Colors">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
          {SWATCHES.map(({ name, className }) => (
            <li key={name} className="flex flex-col gap-2 text-xs">
              <span className={`h-16 rounded-md border ${className}`} />
              {name}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Typography">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-6">
            <h3 className="text-3xl">
              Care that feels <em>personal</em>
            </h3>
            <p>
              Verified doctors and your whole medical file in one place. 12,450
              EGP
            </p>
            <p className="text-sm text-muted-foreground">
              Plus Jakarta Sans, small muted text
            </p>
          </div>
          <div
            lang="ar"
            dir="rtl"
            className="flex flex-col gap-3 rounded-xl border bg-card p-6"
          >
            <h3 className="text-3xl">
              رعاية تحس إنها <em>ليك</em>
            </h3>
            <p>دكاترة موثّقين وملفك الطبي كله في مكان واحد. 12,450 ج.م</p>
            <p className="text-sm text-muted-foreground">
              خط Tajawal، نص صغير بلون هادي
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}

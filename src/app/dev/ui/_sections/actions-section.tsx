import { BellIcon, CalendarIcon, UploadIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

import { Section } from "./section";

export function ActionsSection() {
  return (
    <>
      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            <CalendarIcon aria-hidden />
            Book a doctor
          </Button>
          <Button variant="outline">
            <UploadIcon aria-hidden />
            Upload a lab
          </Button>
          <Button variant="secondary">Explain my cholesterol</Button>
          <Button variant="destructive">Reject</Button>
          <Button variant="ghost">Not now</Button>
          <Button variant="link">See history</Button>
          <Button variant="outline" size="icon" aria-label="Notifications">
            <BellIcon aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Section>

      <Section title="Inputs">
        <div className="grid gap-5 rounded-xl border bg-card p-6 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="full-name">Full name</Label>
            <Input id="full-name" placeholder="Salma Hassan" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="national-id">National ID</Label>
            <Input
              id="national-id"
              inputMode="numeric"
              defaultValue="2980"
              aria-invalid
              aria-describedby="national-id-error"
            />
            <p id="national-id-error" className="text-sm text-destructive">
              Enter all 14 digits.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mrn">MRN</Label>
            <Input id="mrn" defaultValue="MRN-2026-08421" disabled />
          </div>
        </div>
      </Section>
    </>
  );
}

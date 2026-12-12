import { CheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";

import { AiCard } from "~/components/ai/ai-card";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { Section } from "./section";

export function ContentSection() {
  return (
    <>
      <Section title="Badges">
        <div className="flex flex-wrap gap-3">
          <Badge>
            <CheckIcon aria-hidden />
            Confirmed
          </Badge>
          <Badge variant="secondary">Patient account</Badge>
          <Badge variant="warning">Slow · 6 s</Badge>
          <Badge variant="destructive">A bit high</Badge>
          <Badge variant="outline">Draft</Badge>
        </div>
      </Section>

      <Section title="Cards">
        <div className="grid items-start gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Access request</CardTitle>
              <CardDescription>
                Dr. Nadia El-Sayed · Giza Eye Center
              </CardDescription>
              <CardAction>
                <Badge variant="warning">Waiting</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="text-sm">
              Wants to see your <strong>scans and medicines</strong> for{" "}
              <strong>48 hours</strong> before your visit.
            </CardContent>
            <CardFooter className="gap-3">
              <Button variant="outline" className="flex-1">
                Not now
              </Button>
              <Button className="flex-1">Allow</Button>
            </CardFooter>
          </Card>

          <AiCard
            title="Atmen AI says"
            chipLabel="AI"
            disclaimer="This is not a diagnosis. Ask your doctor."
            sources={
              <>
                <Badge variant="secondary">Al-Borg Lab · 18 Nov</Badge>
                <Badge variant="secondary">Al-Borg Lab · 21 Oct</Badge>
              </>
            }
          >
            Your LDL went from <strong>128</strong> to <strong>142</strong>{" "}
            since October. Ask Dr. Tarek about it on Wednesday.
          </AiCard>
        </div>
      </Section>

      <Section title="Alerts">
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Allergy on file: Penicillin</AlertTitle>
          <AlertDescription>
            Every doctor you allow will see this first.
          </AlertDescription>
        </Alert>
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>The lab reader is slow right now</AlertTitle>
        </Alert>
        <Alert variant="success">
          <InfoIcon aria-hidden />
          <AlertDescription>
            We check your National ID once to make sure the file is yours.
          </AlertDescription>
        </Alert>
      </Section>
    </>
  );
}

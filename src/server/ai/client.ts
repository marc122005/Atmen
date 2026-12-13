import "server-only";

import {
  type AnthropicLanguageModelOptions,
  createAnthropic,
} from "@ai-sdk/anthropic";

import { env } from "~/env";

/** Every model the app uses (decision 5). Run `pnpm eval:ai` before changing one (AI-10). */
export const MODELS = { assistant: "claude-opus-5-5" } as const;

const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_API_KEY });

export const getAssistantModel = () => anthropic(MODELS.assistant);

export const ASSISTANT_OPTIONS = {
  anthropic: {
    /** How much the model thinks before it answers. */
    effort: "medium",
    /** Anthropic's filters can stop a harmless medical question. Another Claude model then answers it. */
    fallbacks: "default",
  } satisfies AnthropicLanguageModelOptions,
};

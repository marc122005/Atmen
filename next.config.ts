import type { NextConfig } from "next";

// Imported for its side effect: validates the environment before dev and build (ENV-01).
import "./src/env";

const config: NextConfig = {
  // CLAUDE.md is the only source of AI instructions here, so `next dev` must not write AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;

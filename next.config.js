/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
  // CLAUDE.md is the only source of AI instructions here, so `next dev` must not write AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;

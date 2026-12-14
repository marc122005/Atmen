import { config } from "zod";

// Zod tries eval to check forms faster. The Content-Security-Policy refuses it, and the browser reports that.
config({ jitless: true });

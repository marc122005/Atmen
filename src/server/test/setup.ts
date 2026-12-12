import "dotenv/config";

import { getTestDatabaseUrl } from "../../../prisma/test-database-url";

// Runs before a test file imports the app, so `db` connects to the test database and never to the real one.
const url = getTestDatabaseUrl();
process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;

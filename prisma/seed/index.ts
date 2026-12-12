import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../generated/prisma/client";
import { seedReferenceData } from "./reference";

const url = process.env.DIRECT_URL;
if (!url) throw new Error("DIRECT_URL is missing (see .env.example)");

// Fake people and appointments are added in task 1.7, for local databases only.
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});

try {
  await seedReferenceData(db);
  process.stdout.write("Specialties and areas are ready.\n");
} finally {
  await db.$disconnect();
}

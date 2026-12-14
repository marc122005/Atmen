import "dotenv/config";

import { seedFirstAdmin } from "./admin";
import { createSeedClient } from "./client";
import { seedFakeData, seedManyAppointments } from "./fake";
import { seedReferenceData } from "./reference";

const url = process.env.DIRECT_URL;
if (!url) throw new Error("DIRECT_URL is missing (see .env.example)");

const print = (line: string) => process.stdout.write(`${line}\n`);
const isLocal = ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
const isBig = process.argv.includes("--big");

const db = createSeedClient(url);
try {
  await seedReferenceData(db);
  print("Specialties and areas are ready.");

  const adminEmail = process.env.FIRST_ADMIN_EMAIL;
  if (adminEmail) {
    const added = await seedFirstAdmin(db, adminEmail);
    print(added ? "First admin added." : "There was already an admin.");
  }

  if (isLocal) {
    const added = await seedFakeData(db);
    print(added ? "Fake data added." : "Fake data was already there.");
    if (isBig) {
      const count = await seedManyAppointments(db);
      print(`${count} more appointments added.`);
    }
  } else {
    // A real database must never get made-up patients.
    print("Not a local database, so no fake data was added.");
  }
} finally {
  await db.$disconnect();
}

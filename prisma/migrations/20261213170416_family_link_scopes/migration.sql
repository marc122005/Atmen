-- AlterTable
ALTER TABLE "family_links" ADD COLUMN     "proxy_scopes" "record_scope"[] DEFAULT ARRAY[]::"record_scope"[];

-- Mental health records are never shared through a family link (raw SQL: Prisma has no CHECK constraints).
ALTER TABLE "family_links"
  ADD CONSTRAINT "family_links_no_mental_health" CHECK (NOT ('MENTAL_HEALTH' = ANY ("proxy_scopes")));

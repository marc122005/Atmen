-- Reviews of emergency access (AUDIT-09), and an index that finds rare actions in the log.
ALTER TYPE "audit_action" ADD VALUE 'BREAK_GLASS_REVIEWED';
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

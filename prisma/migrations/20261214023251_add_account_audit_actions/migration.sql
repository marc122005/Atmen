-- What admins do with accounts (AUTH-10, AUDIT-01).
ALTER TYPE "audit_action" ADD VALUE 'ACCOUNT_REACTIVATED';
ALTER TYPE "audit_action" ADD VALUE 'SESSIONS_REVOKED';
ALTER TYPE "audit_action" ADD VALUE 'ADMIN_CREATED';

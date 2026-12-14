-- What admins decide about licenses (AUDIT-01).
ALTER TYPE "audit_action" ADD VALUE 'LICENSE_APPROVED';
ALTER TYPE "audit_action" ADD VALUE 'LICENSE_REJECTED';
ALTER TYPE "audit_action" ADD VALUE 'LICENSE_REVOKED';

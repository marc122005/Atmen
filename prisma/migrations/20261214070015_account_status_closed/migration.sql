-- Closing an account gets its own status, apart from being suspended by an admin (docs/decisions.md #16).
ALTER TYPE "account_status" ADD VALUE 'CLOSED';

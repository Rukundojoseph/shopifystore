-- Accounts created with a temporary password must change it on first sign-in.
ALTER TABLE "users" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

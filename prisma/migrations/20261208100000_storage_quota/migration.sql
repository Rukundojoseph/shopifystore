-- Storage management: per-plan storage limits, per-store admin override,
-- and media object keys / kinds so files can be deleted.

ALTER TABLE "subscription_plans" ADD COLUMN "storageLimitMb" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "stores" ADD COLUMN "storageLimitMb" INTEGER;
ALTER TABLE "media" ADD COLUMN "key" TEXT;
ALTER TABLE "media" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'image';

UPDATE "subscription_plans" SET "storageLimitMb" = 1024 WHERE "key" = 'business';
UPDATE "subscription_plans" SET "storageLimitMb" = 5120 WHERE "key" = 'professional';

-- Backfill keys from the stored URLs (local "/uploads/<key>" or Supabase public URLs).
UPDATE "media" SET "key" = substring("url" FROM '^/uploads/(.+)$') WHERE "url" LIKE '/uploads/%';
UPDATE "media" SET "key" = substring("url" FROM '/storage/v1/object/public/media/(.+)$') WHERE "key" IS NULL AND "url" LIKE '%/storage/v1/object/public/media/%';

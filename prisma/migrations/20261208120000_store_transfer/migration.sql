-- Store export / import: database-backed file storage (exported stores on
-- Neon) and content backups taken before an import replaces a store.

CREATE TABLE "stored_files" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "stored_files_key_key" ON "stored_files"("key");
CREATE INDEX "stored_files_storeId_idx" ON "stored_files"("storeId");
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "store_backups" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_backups_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "store_backups_storeId_createdAt_idx" ON "store_backups"("storeId", "createdAt");
ALTER TABLE "store_backups" ADD CONSTRAINT "store_backups_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

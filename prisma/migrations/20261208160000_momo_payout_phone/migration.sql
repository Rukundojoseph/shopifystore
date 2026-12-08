-- The MTN MoMo number a store receives payouts on, chosen at onboarding.
ALTER TABLE "store_settings" ADD COLUMN "momoPayoutPhone" TEXT;

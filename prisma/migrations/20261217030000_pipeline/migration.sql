ALTER TABLE "Publication" ADD COLUMN "pending" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CollectionRun" ADD COLUMN "scheduledDay" TEXT;
CREATE UNIQUE INDEX "CollectionRun_mode_scheduledDay_key" ON "CollectionRun"("mode","scheduledDay");
CREATE UNIQUE INDEX "one_active_run" ON "CollectionRun"("mode") WHERE "status" IN ('queued','running');

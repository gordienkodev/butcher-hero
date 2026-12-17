CREATE TABLE "OfficialFingerprint" (
  "ruleId" TEXT NOT NULL REFERENCES "ExcludedAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "origin" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  PRIMARY KEY ("origin", "hash", "ruleId")
);

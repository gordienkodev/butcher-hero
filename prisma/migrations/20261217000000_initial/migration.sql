-- CreateTable
CREATE TABLE "Source" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB NOT NULL DEFAULT '{}',
    "lastSuccessfulAt" DATETIME,
    "cursor" TEXT
);

-- CreateTable
CREATE TABLE "Publication" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceType" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "originalUrl" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT,
    "publishedAt" DATETIME,
    "collectedAt" DATETIME NOT NULL,
    "content" TEXT,
    "availability" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    CONSTRAINT "Publication_sourceType_fkey" FOREIGN KEY ("sourceType") REFERENCES "Source" ("type") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PublicationComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "publicationId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "author" TEXT,
    "text" TEXT NOT NULL,
    "publishedAt" DATETIME,
    "collectedAt" DATETIME NOT NULL,
    "contentHash" TEXT NOT NULL,
    CONSTRAINT "PublicationComment_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExcludedAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "platform" TEXT NOT NULL,
    "normalizedAccountOrDomain" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true
);

-- CreateTable
CREATE TABLE "CollectionRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mode" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "stage" TEXT,
    "ownerToken" TEXT,
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" DATETIME,
    "heartbeatAt" DATETIME,
    "endedAt" DATETIME,
    "counters" JSONB NOT NULL DEFAULT '{}',
    "errorCode" TEXT,
    "errorMessage" TEXT
);

-- CreateTable
CREATE TABLE "SourceRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "fetchedCount" INTEGER NOT NULL DEFAULT 0,
    "acceptedCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    CONSTRAINT "SourceRun_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CollectionRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SourceRun_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Analysis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fingerprint" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "result" JSONB,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Digest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "dateKey" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "runId" TEXT NOT NULL,
    CONSTRAINT "Digest_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CollectionRun" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Topic" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "digestId" TEXT NOT NULL,
    "titleRu" TEXT NOT NULL,
    "summaryRu" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "novelty" TEXT NOT NULL,
    "viewpoints" JSONB NOT NULL,
    "claims" JSONB NOT NULL,
    "limitations" JSONB NOT NULL,
    "fingerprint" TEXT NOT NULL,
    CONSTRAINT "Topic_digestId_fkey" FOREIGN KEY ("digestId") REFERENCES "Digest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TopicPublication" (
    "topicId" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',

    PRIMARY KEY ("topicId", "publicationId"),
    CONSTRAINT "TopicPublication_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TopicPublication_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AppSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "timezone" TEXT NOT NULL,
    "dailyTime" TEXT NOT NULL,
    "searchQueries" JSONB NOT NULL,
    "lookback" INTEGER NOT NULL,
    "maxItems" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Source_type_key" ON "Source"("type");

-- CreateIndex
CREATE INDEX "Publication_canonicalUrl_idx" ON "Publication"("canonicalUrl");

-- CreateIndex
CREATE INDEX "Publication_contentHash_idx" ON "Publication"("contentHash");

-- CreateIndex
CREATE INDEX "Publication_collectedAt_idx" ON "Publication"("collectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_sourceType_externalId_origin_key" ON "Publication"("sourceType", "externalId", "origin");

-- CreateIndex
CREATE INDEX "PublicationComment_collectedAt_idx" ON "PublicationComment"("collectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationComment_publicationId_externalId_key" ON "PublicationComment"("publicationId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "ExcludedAccount_platform_type_normalizedAccountOrDomain_key" ON "ExcludedAccount"("platform", "type", "normalizedAccountOrDomain");

-- CreateIndex
CREATE INDEX "CollectionRun_mode_status_requestedAt_idx" ON "CollectionRun"("mode", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "SourceRun_sourceId_finishedAt_idx" ON "SourceRun"("sourceId", "finishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SourceRun_runId_sourceId_key" ON "SourceRun"("runId", "sourceId");

-- CreateIndex
CREATE INDEX "Analysis_fingerprint_idx" ON "Analysis"("fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "Analysis_inputHash_promptVersion_model_key" ON "Analysis"("inputHash", "promptVersion", "model");

-- CreateIndex
CREATE INDEX "Digest_runId_idx" ON "Digest"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "Digest_dateKey_mode_key" ON "Digest"("dateKey", "mode");

-- CreateIndex
CREATE UNIQUE INDEX "Topic_digestId_fingerprint_key" ON "Topic"("digestId", "fingerprint");

-- CreateIndex
CREATE INDEX "TopicPublication_publicationId_idx" ON "TopicPublication"("publicationId");

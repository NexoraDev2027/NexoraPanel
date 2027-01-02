-- CreateTable
CREATE TABLE "PterodactylIntegration" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'primary',
    "baseUrl" TEXT NOT NULL,
    "encryptedToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "lastCheckAt" DATETIME,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "PterodactylIntegration_baseUrl_key" ON "PterodactylIntegration"("baseUrl");

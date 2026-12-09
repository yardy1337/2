-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "approvedPaymentHours" INTEGER NOT NULL DEFAULT 24;

-- CreateTable
CREATE TABLE "TestProviderPayment" (
    "id" TEXT NOT NULL,
    "amountKop" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "refundedKop" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TestProviderPayment_pkey" PRIMARY KEY ("id")
);

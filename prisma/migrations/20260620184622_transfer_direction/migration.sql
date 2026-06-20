-- CreateEnum
CREATE TYPE "TransferDirection" AS ENUM ('OUT', 'IN');

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "transferDirection" "TransferDirection";

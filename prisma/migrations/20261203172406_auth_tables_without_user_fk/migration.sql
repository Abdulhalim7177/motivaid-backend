-- DropForeignKey
ALTER TABLE "auth_email_tokens" DROP CONSTRAINT "auth_email_tokens_user_id_fkey";

-- DropForeignKey
ALTER TABLE "auth_refresh_tokens" DROP CONSTRAINT "auth_refresh_tokens_user_id_fkey";

-- DropForeignKey
ALTER TABLE "auth_sessions" DROP CONSTRAINT "auth_sessions_user_id_fkey";

-- AlterTable
ALTER TABLE "auth_email_tokens" ALTER COLUMN "user_id" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "auth_refresh_tokens" ALTER COLUMN "user_id" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "auth_sessions" ALTER COLUMN "user_id" SET DATA TYPE TEXT;

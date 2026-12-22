import { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveAiChatSessionMode20261222080000
  implements MigrationInterface
{
  name = 'RemoveAiChatSessionMode20261222080000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "ai_chat_sessions"
        DROP CONSTRAINT IF EXISTS "CHK_ai_chat_sessions_mode",
        DROP COLUMN IF EXISTS "mode"
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "ai_chat_sessions"
        ADD COLUMN "mode" varchar(32) NOT NULL DEFAULT 'JOB_SEARCH'
    `);
    await queryRunner.query(`
      ALTER TABLE "ai_chat_sessions"
        ALTER COLUMN "mode" DROP DEFAULT,
        ADD CONSTRAINT "CHK_ai_chat_sessions_mode"
          CHECK ("mode" IN ('JOB_SEARCH', 'CV_ANALYSIS', 'CV_JOB_COMPARISON', 'ADVICE'))
    `);
  }
}

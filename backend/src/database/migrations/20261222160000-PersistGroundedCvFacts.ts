import { MigrationInterface, QueryRunner } from 'typeorm';

export class PersistGroundedCvFacts20261222160000
  implements MigrationInterface
{
  name = 'PersistGroundedCvFacts20261222160000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "user_cvs" ADD COLUMN IF NOT EXISTS "groundedFacts" jsonb NULL',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "user_cvs" DROP COLUMN IF EXISTS "groundedFacts"',
    );
  }
}

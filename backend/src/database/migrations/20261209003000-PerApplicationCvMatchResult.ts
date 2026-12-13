import { MigrationInterface, QueryRunner } from 'typeorm';

export class PerApplicationCvMatchResult20261209003000
  implements MigrationInterface
{
  name = 'PerApplicationCvMatchResult20261209003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IF EXISTS "UQ_cv_match_results_cv_job"',
    );
    await queryRunner.query(
      'DROP INDEX IF EXISTS "UQ_cv_match_results_online_cv_job"',
    );
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_cv_match_results_cv_job"
      ON "cv_match_results" ("cvId", "jobId")
      WHERE "cvId" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_cv_match_results_online_cv_job"
      ON "cv_match_results" ("onlineCvId", "jobId")
      WHERE "onlineCvId" IS NOT NULL
    `);

    await queryRunner.query(`
      WITH ranked_app_matches AS (
        SELECT "_id",
               ROW_NUMBER() OVER (
                 PARTITION BY "applicationId"
                 ORDER BY
                   CASE WHEN "status" = 'COMPLETED' THEN 0 ELSE 1 END,
                   "processedAt" DESC NULLS LAST,
                   "updatedAt" DESC NULLS LAST,
                   "_id" DESC
               ) AS rn
        FROM "cv_match_results"
        WHERE "applicationId" IS NOT NULL
      )
      DELETE FROM "cv_match_results" m
      USING ranked_app_matches r
      WHERE m."_id" = r."_id" AND r.rn > 1
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_cv_match_results_application"
      ON "cv_match_results" ("applicationId")
      WHERE "applicationId" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IF EXISTS "UQ_cv_match_results_application"',
    );
    await queryRunner.query(
      'DROP INDEX IF EXISTS "IDX_cv_match_results_online_cv_job"',
    );
    await queryRunner.query(
      'DROP INDEX IF EXISTS "IDX_cv_match_results_cv_job"',
    );

    await queryRunner.query(`
      WITH ranked_cv_matches AS (
        SELECT "_id",
               ROW_NUMBER() OVER (
                 PARTITION BY "cvId", "jobId"
                 ORDER BY
                   CASE WHEN "status" = 'COMPLETED' THEN 0 ELSE 1 END,
                   "processedAt" DESC NULLS LAST,
                   "updatedAt" DESC NULLS LAST,
                   "_id" DESC
               ) AS rn
        FROM "cv_match_results"
        WHERE "cvId" IS NOT NULL
      )
      DELETE FROM "cv_match_results" m
      USING ranked_cv_matches r
      WHERE m."_id" = r."_id" AND r.rn > 1
    `);

    await queryRunner.query(`
      WITH ranked_online_cv_matches AS (
        SELECT "_id",
               ROW_NUMBER() OVER (
                 PARTITION BY "onlineCvId", "jobId"
                 ORDER BY
                   CASE WHEN "status" = 'COMPLETED' THEN 0 ELSE 1 END,
                   "processedAt" DESC NULLS LAST,
                   "updatedAt" DESC NULLS LAST,
                   "_id" DESC
               ) AS rn
        FROM "cv_match_results"
        WHERE "onlineCvId" IS NOT NULL
      )
      DELETE FROM "cv_match_results" m
      USING ranked_online_cv_matches r
      WHERE m."_id" = r."_id" AND r.rn > 1
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_cv_match_results_cv_job"
      ON "cv_match_results" ("cvId", "jobId")
      WHERE "cvId" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_cv_match_results_online_cv_job"
      ON "cv_match_results" ("onlineCvId", "jobId")
      WHERE "onlineCvId" IS NOT NULL
    `);
  }
}

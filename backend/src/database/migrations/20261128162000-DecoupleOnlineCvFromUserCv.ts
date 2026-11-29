import { MigrationInterface, QueryRunner } from 'typeorm';

export class DecoupleOnlineCvFromUserCv20261128162000
  implements MigrationInterface
{
  name = 'DecoupleOnlineCvFromUserCv20261128162000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add onlineCvId on applications and allow cvId to be null when OnlineCV is selected
    await queryRunner.query(
      'ALTER TABLE "applications" ADD COLUMN IF NOT EXISTS "onlineCvId" uuid',
    );
    await queryRunner.query(
      'ALTER TABLE "applications" ALTER COLUMN "cvId" DROP NOT NULL',
    );

    // Sync missing pdfUrl back onto online_cvs before deleting legacy bridge rows
    await queryRunner.query(`
      UPDATE "online_cvs" o
      SET "pdfUrl" = u."url"
      FROM "user_cvs" u
      WHERE u."onlineCvId" = o."_id"
        AND (o."pdfUrl" IS NULL OR o."pdfUrl" = '')
        AND u."url" IS NOT NULL
        AND u."url" <> ''
    `);

    // Backfill applications pointing at legacy user_cvs bridge rows
    await queryRunner.query(`
      UPDATE "applications" a
      SET "onlineCvId" = u."onlineCvId",
          "cvId" = NULL
      FROM "user_cvs" u
      WHERE a."cvId" = u."_id"
        AND u."onlineCvId" IS NOT NULL
        AND EXISTS (SELECT 1 FROM "online_cvs" o WHERE o."_id" = u."onlineCvId")
    `);

    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_applications_online_cv_id" ON "applications" ("onlineCvId")',
    );
    await queryRunner.query(`
      ALTER TABLE "applications"
      DROP CONSTRAINT IF EXISTS "FK_applications_online_cv"
    `);
    await queryRunner.query(`
      ALTER TABLE "applications"
      ADD CONSTRAINT "FK_applications_online_cv"
      FOREIGN KEY ("onlineCvId") REFERENCES "online_cvs"("_id") ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "applications"
      DROP CONSTRAINT IF EXISTS "CHK_applications_cv_exclusive"
    `);
    await queryRunner.query(`
      ALTER TABLE "applications"
      ADD CONSTRAINT "CHK_applications_cv_exclusive"
      CHECK ("cvId" IS NULL OR "onlineCvId" IS NULL)
    `);

    // 2. Add onlineCvId on cv_match_results and allow cvId to be null
    await queryRunner.query(
      'ALTER TABLE "cv_match_results" ADD COLUMN IF NOT EXISTS "onlineCvId" uuid',
    );
    await queryRunner.query(
      'ALTER TABLE "cv_match_results" ALTER COLUMN "cvId" DROP NOT NULL',
    );

    // Deduplicate any duplicate (onlineCvId, jobId) match records from bridge rows
    await queryRunner.query(`
      WITH bridge_matches AS (
        SELECT m."_id",
               ROW_NUMBER() OVER (
                 PARTITION BY u."onlineCvId", m."jobId"
                 ORDER BY
                   CASE WHEN m."status" = 'COMPLETED' THEN 0 ELSE 1 END,
                   m."processedAt" DESC NULLS LAST,
                   m."updatedAt" DESC NULLS LAST,
                   m."_id" DESC
               ) AS rn
        FROM "cv_match_results" m
        INNER JOIN "user_cvs" u ON m."cvId" = u."_id"
        WHERE u."onlineCvId" IS NOT NULL
      )
      DELETE FROM "cv_match_results" m
      USING bridge_matches bm
      WHERE m."_id" = bm."_id" AND bm.rn > 1
    `);

    // Move bridge cv_match_results to direct onlineCvId
    await queryRunner.query(`
      UPDATE "cv_match_results" m
      SET "onlineCvId" = u."onlineCvId",
          "cvId" = NULL
      FROM "user_cvs" u
      WHERE m."cvId" = u."_id"
        AND u."onlineCvId" IS NOT NULL
        AND EXISTS (SELECT 1 FROM "online_cvs" o WHERE o."_id" = u."onlineCvId")
    `);

    await queryRunner.query(
      'DROP INDEX IF EXISTS "IDX_b3ac166cd9f58b60dff73e506a"',
    );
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
    await queryRunner.query(`
      ALTER TABLE "cv_match_results"
      DROP CONSTRAINT IF EXISTS "FK_cv_match_results_online_cv"
    `);
    await queryRunner.query(`
      ALTER TABLE "cv_match_results"
      ADD CONSTRAINT "FK_cv_match_results_online_cv"
      FOREIGN KEY ("onlineCvId") REFERENCES "online_cvs"("_id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "cv_match_results"
      DROP CONSTRAINT IF EXISTS "CHK_cv_match_results_single_cv_source"
    `);
    await queryRunner.query(`
      ALTER TABLE "cv_match_results"
      ADD CONSTRAINT "CHK_cv_match_results_single_cv_source"
      CHECK (("cvId" IS NOT NULL AND "onlineCvId" IS NULL) OR ("cvId" IS NULL AND "onlineCvId" IS NOT NULL))
    `);

    // 3. Remove legacy OnlineCV shadow rows and column from user_cvs
    await queryRunner.query(
      'DELETE FROM "user_cvs" WHERE "onlineCvId" IS NOT NULL',
    );
    await queryRunner.query(
      'ALTER TABLE "user_cvs" DROP COLUMN IF EXISTS "onlineCvId"',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "user_cvs" ADD COLUMN IF NOT EXISTS "onlineCvId" uuid',
    );

    // Re-create synthetic bridge user_cvs rows for existing direct OnlineCV references
    await queryRunner.query(`
      INSERT INTO "user_cvs" (
        "_id", "url", "title", "onlineCvId", "fileType", "userId",
        "isPrimary", "isSearchable", "parseStatus", "isDeleted",
        "createdAt", "updatedAt"
      )
      SELECT
        gen_random_uuid(),
        COALESCE(NULLIF(o."pdfUrl", ''), 'online-cv://' || o."_id"::text),
        COALESCE(o."title", o."position", o."fullName", 'CV Online'),
        o."_id",
        'online',
        o."userId",
        false,
        o."isSearchable",
        'READY',
        o."isDeleted",
        o."createdAt",
        o."updatedAt"
      FROM "online_cvs" o
      WHERE EXISTS (
          SELECT 1 FROM "applications" a WHERE a."onlineCvId" = o."_id"
        )
        OR EXISTS (
          SELECT 1 FROM "cv_match_results" m WHERE m."onlineCvId" = o."_id"
        )
    `);

    await queryRunner.query(`
      UPDATE "applications" a
      SET "cvId" = u."_id"
      FROM "user_cvs" u
      WHERE a."onlineCvId" IS NOT NULL
        AND a."onlineCvId" = u."onlineCvId"
    `);

    await queryRunner.query(`
      UPDATE "cv_match_results" m
      SET "cvId" = u."_id"
      FROM "user_cvs" u
      WHERE m."onlineCvId" IS NOT NULL
        AND m."onlineCvId" = u."onlineCvId"
    `);

    await queryRunner.query(`
      ALTER TABLE "cv_match_results"
      DROP CONSTRAINT IF EXISTS "CHK_cv_match_results_single_cv_source"
    `);
    await queryRunner.query(`
      ALTER TABLE "cv_match_results"
      DROP CONSTRAINT IF EXISTS "FK_cv_match_results_online_cv"
    `);
    await queryRunner.query(
      'DROP INDEX IF EXISTS "UQ_cv_match_results_online_cv_job"',
    );
    await queryRunner.query(
      'DROP INDEX IF EXISTS "UQ_cv_match_results_cv_job"',
    );
    await queryRunner.query(
      'CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b3ac166cd9f58b60dff73e506a" ON "cv_match_results" ("cvId", "jobId")',
    );
    await queryRunner.query(
      'ALTER TABLE "cv_match_results" DROP COLUMN IF EXISTS "onlineCvId"',
    );

    await queryRunner.query(`
      ALTER TABLE "applications"
      DROP CONSTRAINT IF EXISTS "CHK_applications_cv_exclusive"
    `);
    await queryRunner.query(`
      ALTER TABLE "applications"
      DROP CONSTRAINT IF EXISTS "FK_applications_online_cv"
    `);
    await queryRunner.query(
      'DROP INDEX IF EXISTS "IDX_applications_online_cv_id"',
    );
    await queryRunner.query(
      'ALTER TABLE "applications" DROP COLUMN IF EXISTS "onlineCvId"',
    );
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class OnlineCvTemplateTypeVarchar20261220003000
  implements MigrationInterface
{
  name = 'OnlineCvTemplateTypeVarchar20261220003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        enum_type_name text;
      BEGIN
        SELECT udt_name INTO enum_type_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'online_cvs'
          AND column_name = 'templateType';

        IF enum_type_name IS NOT NULL AND enum_type_name <> 'varchar' THEN
          ALTER TABLE "online_cvs"
            ALTER COLUMN "templateType" TYPE varchar(64)
            USING "templateType"::text;
        END IF;

        ALTER TABLE "online_cvs"
          ALTER COLUMN "templateType" SET DEFAULT 'template1';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM "online_cvs"
          WHERE "templateType" NOT IN ('template1', 'template2')
        ) THEN
          RAISE EXCEPTION 'Cannot revert online_cvs.templateType to enum: custom template IDs exist';
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_type WHERE typname = 'online_cvs_templatetype_enum'
        ) THEN
          CREATE TYPE "online_cvs_templatetype_enum" AS ENUM ('template1', 'template2');
        END IF;

        ALTER TABLE "online_cvs"
          ALTER COLUMN "templateType" DROP DEFAULT;

        ALTER TABLE "online_cvs"
          ALTER COLUMN "templateType" TYPE "online_cvs_templatetype_enum"
          USING "templateType"::"online_cvs_templatetype_enum";

        ALTER TABLE "online_cvs"
          ALTER COLUMN "templateType" SET DEFAULT 'template1';
      END $$;
    `);
  }
}

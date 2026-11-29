import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource, IsNull, Not } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Company } from '../companies/entities/company.entity';
import { Job } from '../jobs/entities/job.entity';
import { UserCV } from '../usercvs/entities/usercv.entity';
import { OnlineCV } from '../online-cvs/entities/online-cv.entity';
import { Application } from '../applications/entities/application.entity';
import {
  CVMatchResult,
  CVProcessingStatus,
} from '../ai-matching/entities/cv-match-result.entity';
import { onlineCvContentHash } from '../online-cvs/online-cv-snapshot.utils';

dotenv.config();

const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres123',
  database: process.env.DB_DATABASE || 'recruitment_db',
  entities: [User, Company, Job, UserCV, OnlineCV, Application, CVMatchResult],
  synchronize: false,
});

async function main() {
  await AppDataSource.initialize();

  const userCvRepo = AppDataSource.getRepository(UserCV);
  const onlineCvRepo = AppDataSource.getRepository(OnlineCV);
  const applicationRepo = AppDataSource.getRepository(Application);
  const matchRepo = AppDataSource.getRepository(CVMatchResult);

  // 1. Clean any leftover fileType='online' rows in user_cvs (uploaded CVs only)
  const residualOnlineInUserCvs = await userCvRepo.find({
    where: { fileType: 'online' },
  });
  let deletedResidualUserCvs = 0;
  for (const row of residualOnlineInUserCvs) {
    const referencedByApp = await applicationRepo.count({
      where: { cvId: row._id },
    });
    const referencedByMatch = await matchRepo.count({
      where: { cvId: row._id },
    });
    if (referencedByApp === 0 && referencedByMatch === 0) {
      await userCvRepo.delete({ _id: row._id });
      deletedResidualUserCvs += 1;
    }
  }

  // 2. Reconcile OnlineCV match hashes for migrated OnlineCV match results
  const onlineMatches = await matchRepo.find({
    where: { onlineCvId: Not(IsNull()) },
    relations: ['onlineCv'],
  });
  let updatedMatchHashes = 0;
  for (const match of onlineMatches) {
    if (!match.onlineCv) {
      continue;
    }
    const canonicalHash = onlineCvContentHash(match.onlineCv);
    if (
      canonicalHash &&
      match.status === CVProcessingStatus.COMPLETED &&
      match.contentHash !== canonicalHash
    ) {
      await matchRepo.update(match._id, { contentHash: canonicalHash });
      updatedMatchHashes += 1;
    }
  }

  // 3. Report final database integrity counts
  const [
    totalUserCvs,
    totalOnlineCvs,
    totalApps,
    appsWithUpload,
    appsWithOnline,
    appsWithBoth,
    totalMatches,
    matchesWithUpload,
    matchesWithOnline,
  ] = await Promise.all([
    userCvRepo.count(),
    onlineCvRepo.count(),
    applicationRepo.count(),
    applicationRepo.count({ where: { cvId: Not(IsNull()) } }),
    applicationRepo.count({ where: { onlineCvId: Not(IsNull()) } }),
    applicationRepo.count({
      where: { cvId: Not(IsNull()), onlineCvId: Not(IsNull()) },
    }),
    matchRepo.count(),
    matchRepo.count({ where: { cvId: Not(IsNull()) } }),
    matchRepo.count({ where: { onlineCvId: Not(IsNull()) } }),
  ]);

  console.log(
    JSON.stringify(
      {
        deletedResidualUserCvs,
        updatedMatchHashes,
        summary: {
          userCvs: totalUserCvs,
          onlineCvs: totalOnlineCvs,
          applications: {
            total: totalApps,
            uploaded: appsWithUpload,
            online: appsWithOnline,
            bothNonNull: appsWithBoth,
          },
          cvMatchResults: {
            total: totalMatches,
            uploaded: matchesWithUpload,
            online: matchesWithOnline,
          },
        },
      },
      null,
      2,
    ),
  );

  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error('Data reconciliation failed:', err);
  process.exit(1);
});

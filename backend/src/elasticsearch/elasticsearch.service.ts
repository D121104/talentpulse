import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@elastic/elasticsearch';
import { Job } from 'src/jobs/entities/job.entity';

export const TALENTPULSE_JOBS_INDEX = 'talentpulse_jobs';

export interface ElasticsearchJobDoc {
  _id: string;
  name: string;
  description: string;
  skills: string[];
  company: {
    _id: string;
    name: string;
    logo?: string;
    isActive?: boolean;
    scale?: string;
    address?: string;
  };
  salary: number;
  level: string;
  workingModel?: string;
  education?: string;
  benefits?: string[];
  categories?: string[];
  location: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  isHot: boolean;
  boostedAt: string | null;
  boostExpiresAt: string | null;
  isFeatured: boolean;
  isUrgent: boolean;
  isDeleted: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class ElasticsearchService implements OnModuleInit {
  private readonly logger = new Logger(ElasticsearchService.name);
  private client: Client;

  constructor(private readonly configService: ConfigService) {
    const node =
      this.configService.get<string>('ELASTICSEARCH_NODE') ||
      'http://localhost:9200';
    this.client = new Client({
      node,
    });
  }

  async onModuleInit() {
    try {
      await this.ensureIndexExists();
    } catch (err) {
      this.logger.warn(
        `Could not initialize Elasticsearch index on startup: ${err.message}`,
      );
    }
  }

  getClient(): Client {
    return this.client;
  }

  /**
   * Khởi tạo Index với Mapping & Multi-field Analyzers chuẩn
   */
  async ensureIndexExists(): Promise<void> {
    try {
      const exists = await this.client.indices.exists({
        index: TALENTPULSE_JOBS_INDEX,
      });

      if (!exists) {
        this.logger.log(
          `Creating Elasticsearch index "${TALENTPULSE_JOBS_INDEX}"...`,
        );
        await this.client.indices.create({
          index: TALENTPULSE_JOBS_INDEX,
          settings: {
            analysis: {
              analyzer: {
                vi_text_analyzer: {
                  type: 'custom',
                  tokenizer: 'standard',
                  filter: ['lowercase', 'asciifolding'],
                },
                autocomplete_analyzer: {
                  type: 'custom',
                  tokenizer: 'autocomplete_tokenizer',
                  filter: ['lowercase', 'asciifolding'],
                },
              },
              tokenizer: {
                autocomplete_tokenizer: {
                  type: 'edge_ngram',
                  min_gram: 2,
                  max_gram: 15,
                  token_chars: ['letter', 'digit'],
                },
              },
            },
          },
          mappings: {
            properties: {
              name: {
                type: 'text',
                analyzer: 'vi_text_analyzer',
                fields: {
                  raw: { type: 'keyword' },
                  autocomplete: {
                    type: 'text',
                    analyzer: 'autocomplete_analyzer',
                    search_analyzer: 'vi_text_analyzer',
                  },
                },
              },
              description: { type: 'text', analyzer: 'vi_text_analyzer' },
              skills: {
                type: 'keyword',
                fields: {
                  text: { type: 'text', analyzer: 'vi_text_analyzer' },
                },
              },
              company: {
                properties: {
                  _id: { type: 'keyword' },
                  name: {
                    type: 'text',
                    analyzer: 'vi_text_analyzer',
                    fields: { raw: { type: 'keyword' } },
                  },
                  logo: { type: 'keyword', index: false },
                  isActive: { type: 'boolean' },
                  scale: { type: 'keyword', index: false },
                  address: { type: 'keyword', index: false },
                },
              },
              salary: { type: 'long' },
              categories: {
                type: 'text',
                analyzer: 'vi_text_analyzer',
                fields: { raw: { type: 'keyword' } },
              },
              location: {
                type: 'keyword',
                fields: {
                  text: { type: 'text', analyzer: 'vi_text_analyzer' },
                },
              },
              level: { type: 'keyword' },
              isHot: { type: 'boolean' },
              boostedAt: { type: 'date' },
              boostExpiresAt: { type: 'date' },
              isFeatured: { type: 'boolean' },
              isUrgent: { type: 'boolean' },
              isActive: { type: 'boolean' },
              isDeleted: { type: 'boolean' },
              startDate: { type: 'date' },
              endDate: { type: 'date' },
              createdAt: { type: 'date' },
              updatedAt: { type: 'date' },
            },
          },
        });
        this.logger.log(
          `Elasticsearch index "${TALENTPULSE_JOBS_INDEX}" created successfully`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to ensure Elasticsearch index: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Chuyển đổi Job entity sang document chuẩn của Elasticsearch (không chứa _id trong source body)
   */
  transformJobToDoc(job: Job): Omit<ElasticsearchJobDoc, '_id'> {
    const rawSkills = Array.isArray(job.skills) ? job.skills : [];
    // Normalize skills to lowercase for precise terms match
    const normalizedSkills = rawSkills
      .map((s) => (typeof s === 'string' ? s.trim().toLowerCase() : ''))
      .filter(Boolean);

    return {
      name: job.name || '',
      description: job.description || '',
      skills: normalizedSkills,
      company: {
        _id: job.company?._id || '',
        name: job.company?.name || '',
        logo: job.company?.logo || '',
        isActive: job.company?.isActive !== false,
        scale: job.company?.scale || '',
        address: job.company?.address || '',
      },
      salary: Number(job.salary) || 0,
      level: job.level || '',
      workingModel: job.workingModel || 'Làm việc tại văn phòng / Onsite',
      education: job.education || 'Đại học trở lên',
      benefits: Array.isArray(job.benefits) ? job.benefits : [],
      categories: Array.isArray(job.categories) ? job.categories : [],
      location: job.location || '',
      startDate: job.startDate ? new Date(job.startDate).toISOString() : null,
      endDate: job.endDate ? new Date(job.endDate).toISOString() : null,
      isActive: job.isActive !== false,
      isHot: Boolean(
        job.isHot &&
          (!job.boostExpiresAt || new Date(job.boostExpiresAt) > new Date()),
      ),
      boostedAt: job.boostedAt ? new Date(job.boostedAt).toISOString() : null,
      boostExpiresAt: job.boostExpiresAt
        ? new Date(job.boostExpiresAt).toISOString()
        : null,
      isFeatured: Boolean(job.isFeatured),
      isUrgent: Boolean(job.isUrgent),
      isDeleted: Boolean(job.isDeleted),
      deletedAt: job.deletedAt ? new Date(job.deletedAt).toISOString() : null,
      createdAt: job.createdAt
        ? new Date(job.createdAt).toISOString()
        : new Date().toISOString(),
      updatedAt: job.updatedAt
        ? new Date(job.updatedAt).toISOString()
        : new Date().toISOString(),
    };
  }

  /**
   * Index (Thêm/Sửa) một Job vào Elasticsearch với Document ID = job._id (Idempotent)
   */
  async indexJob(job: Job): Promise<void> {
    if (!job || !job._id) return;
    const doc = this.transformJobToDoc(job);
    await this.client.index({
      index: TALENTPULSE_JOBS_INDEX,
      id: job._id,
      document: doc,
      refresh: 'wait_for',
    });
  }

  /**
   * Xóa Job khỏi Elasticsearch
   */
  async deleteJob(jobId: string): Promise<void> {
    if (!jobId) return;
    try {
      await this.client.delete({
        index: TALENTPULSE_JOBS_INDEX,
        id: jobId,
        refresh: 'wait_for',
      });
    } catch (err) {
      if (err.meta?.statusCode !== 404) {
        this.logger.warn(
          `Failed to delete job ${jobId} from ES: ${err.message}`,
        );
      }
    }
  }

  /**
   * Bulk index một danh sách jobs (Dùng cho script đồng bộ dữ liệu)
   */
  async bulkIndexJobs(jobs: Job[]): Promise<{ count: number; errors: any[] }> {
    if (!jobs || jobs.length === 0) return { count: 0, errors: [] };

    await this.ensureIndexExists();

    const operations = jobs.flatMap((job) => [
      { index: { _index: TALENTPULSE_JOBS_INDEX, _id: job._id } },
      this.transformJobToDoc(job),
    ]);

    const bulkResponse = await this.client.bulk({
      refresh: true,
      operations,
    });

    if (bulkResponse.errors) {
      const erroredDocuments = bulkResponse.items.filter((item: any) => {
        const operation = Object.keys(item)[0];
        return item[operation].error;
      });
      this.logger.error(`Bulk index had ${erroredDocuments.length} errors`);
      return {
        count: jobs.length - erroredDocuments.length,
        errors: erroredDocuments,
      };
    }

    return { count: jobs.length, errors: [] };
  }

  private buildActiveJobFilters(nowIso: string): any[] {
    return [
      { term: { isActive: true } },
      { term: { isDeleted: false } },
      {
        bool: {
          must_not: { term: { 'company.isActive': false } },
        },
      },
      {
        bool: {
          should: [
            { bool: { must_not: { exists: { field: 'startDate' } } } },
            { range: { startDate: { lte: nowIso } } },
          ],
        },
      },
      {
        bool: {
          should: [
            { bool: { must_not: { exists: { field: 'endDate' } } } },
            { range: { endDate: { gt: nowIso } } },
          ],
        },
      },
    ];
  }

  private buildActiveHotFilter(nowIso: string): any {
    return {
      bool: {
        filter: [
          { term: { isHot: true } },
          {
            bool: {
              should: [
                { bool: { must_not: { exists: { field: 'boostExpiresAt' } } } },
                { range: { boostExpiresAt: { gt: nowIso } } },
              ],
            },
          },
        ],
      },
    };
  }

  private normalizeEsHit(hit: any, nowMs: number) {
    const source = (hit._source as any) || {};
    const isHot = Boolean(
      source.isHot &&
        (!source.boostExpiresAt ||
          new Date(source.boostExpiresAt).getTime() > nowMs),
    );
    return {
      _id: hit._id,
      ...source,
      isHot,
      _score: hit._score,
    };
  }

  private buildActiveHotQuery(nowIso: string, boost: number): any {
    const base = this.buildActiveHotFilter(nowIso);
    return {
      bool: {
        ...base.bool,
        boost,
      },
    };
  }

  private buildLandingPopularQuery(
    nowIso: string,
    candidateSkills: string[],
  ): { query: any; isPersonalized: boolean } {
    const normalizedCandidateSkills = candidateSkills
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const isPersonalized = normalizedCandidateSkills.length > 0;
    const filterConditions = this.buildActiveJobFilters(nowIso);

    if (isPersonalized) {
      const candidateSkillsString = candidateCandidateSkillsToQuery(
        normalizedCandidateSkills,
      );
      return {
        isPersonalized: true,
        query: {
          function_score: {
            query: {
              bool: {
                filter: filterConditions,
                should: [
                  {
                    terms: {
                      skills: normalizedCandidateSkills,
                      boost: 6.0,
                    },
                  },
                  {
                    match: {
                      name: {
                        query: candidateSkillsString,
                        boost: 3.0,
                      },
                    },
                  },
                  {
                    match: {
                      description: {
                        query: candidateSkillsString,
                        boost: 1.0,
                      },
                    },
                  },
                  this.buildActiveHotQuery(nowIso, 2.5),
                  {
                    term: {
                      isFeatured: {
                        value: true,
                        boost: 1.0,
                      },
                    },
                  },
                ],
                minimum_should_match: 1,
              },
            },
            functions: [
              {
                gauss: {
                  createdAt: {
                    origin: 'now',
                    scale: '14d',
                    decay: 0.5,
                  },
                },
                weight: 0.8,
              },
            ],
            score_mode: 'sum',
            boost_mode: 'sum',
          },
        },
      };
    }

    return {
      isPersonalized: false,
      query: {
        function_score: {
          query: {
            bool: {
              filter: filterConditions,
              should: [
                this.buildActiveHotQuery(nowIso, 4.0),
                {
                  term: {
                    isFeatured: {
                      value: true,
                      boost: 2.0,
                    },
                  },
                },
                {
                  term: {
                    isUrgent: {
                      value: true,
                      boost: 1.5,
                    },
                  },
                },
              ],
            },
          },
          functions: [
            {
              gauss: {
                createdAt: {
                  origin: 'now',
                  scale: '7d',
                  decay: 0.5,
                },
              },
              weight: 1.2,
            },
          ],
          score_mode: 'sum',
          boost_mode: 'sum',
        },
      },
    };
  }

  /**
   * Truy vấn danh sách việc làm phổ biến/tốt nhất cho Landing Page
   * Áp dụng Additive Scoring & Hot Boost có kiểm soát
   */
  async searchLandingPopularJobs(options: {
    candidateSkills?: string[];
    size?: number;
  }): Promise<{ jobs: any[]; total: number; isPersonalized: boolean }> {
    const { candidateSkills = [], size = 45 } = options;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const runSearch = async (skills: string[]) => {
      const { query, isPersonalized } = this.buildLandingPopularQuery(
        nowIso,
        skills,
      );
      const response = await this.client.search({
        index: TALENTPULSE_JOBS_INDEX,
        size,
        body: {
          query,
          sort: [
            { _score: { order: 'desc' } },
            { createdAt: { order: 'desc' } },
          ],
        },
      });
      const hits = response.hits?.hits || [];
      const total =
        typeof response.hits?.total === 'number'
          ? response.hits.total
          : (response.hits?.total as any)?.value || hits.length;
      return {
        jobs: hits.map((hit) => this.normalizeEsHit(hit, nowMs)),
        total,
        isPersonalized,
      };
    };

    try {
      const primary = await runSearch(candidateSkills);
      if (primary.isPersonalized && primary.jobs.length === 0) {
        return await runSearch([]);
      }
      return primary;
    } catch (err) {
      this.logger.error(`Error querying Elasticsearch: ${err.message}`);
      return { jobs: [], total: 0, isPersonalized: false };
    }
  }

  /**
   * Tìm kiếm việc làm tổng hợp theo nhiều tiêu chí (Full Job Search)
   */
  async searchJobs(params: {
    query?: string;
    location?: string;
    skills?: string[];
    level?: string;
    minSalary?: number;
    maxSalary?: number;
    negotiable?: boolean;
    isHot?: boolean;
    isFeatured?: boolean;
    isUrgent?: boolean;
    companyId?: string;
    sort?: 'relevance' | 'newest' | 'salary_desc' | 'salary_asc';
    page?: number;
    limit?: number;
  }): Promise<{
    jobs: any[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const {
      query: keyword,
      location,
      skills = [],
      level,
      minSalary,
      maxSalary,
      negotiable,
      isHot,
      isFeatured,
      isUrgent,
      companyId,
      sort = 'relevance',
      page = 1,
      limit = 10,
    } = params;

    const from = (page - 1) * limit;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const normalizedKeyword = keyword?.trim() || '';

    const filter: any[] = this.buildActiveJobFilters(nowIso);

    if (location && location.trim() && location.trim() !== 'Tất cả địa điểm') {
      const rawLocation = location.trim();
      const locShould: any[] = [];

      // Split multiple locations if separated by semicolon
      const subLocations = rawLocation
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);

      for (const subLoc of subLocations) {
        // Strip district counts like "Hà Nội (2 quận)"
        const cleanSubLoc = subLoc.replace(/\s*\([^)]*\)/g, '').trim();
        const cityEntry = VIETNAM_CITY_ALIASES.find((entry) =>
          entry.pattern.test(cleanSubLoc),
        );

        if (cityEntry) {
          for (const variant of cityEntry.variants) {
            locShould.push({
              match_phrase: {
                'location.text': { query: variant, boost: variant === cityEntry.canonical ? 3.0 : 2.0 },
              },
            });
          }
        } else {
          locShould.push(
            {
              match_phrase: {
                'location.text': { query: cleanSubLoc, boost: 3.0 },
              },
            },
            {
              match: {
                'location.text': { query: cleanSubLoc, operator: 'and' },
              },
            },
          );
        }

        // If sub-location has hyphen like "Hà Nội - Cầu Giấy", match district as well
        if (cleanSubLoc.includes('-')) {
          const parts = cleanSubLoc
            .split('-')
            .map((p) => p.trim())
            .filter(Boolean);
          for (const part of parts) {
            locShould.push({
              match_phrase: { 'location.text': { query: part, boost: 2.5 } },
            });
          }
        }
      }

      if (locShould.length > 0) {
        filter.push({
          bool: {
            should: locShould,
            minimum_should_match: 1,
          },
        });
      }
    }

    if (skills.length > 0) {
      const normalizedSkills = skills.map((s) => s.trim().toLowerCase());
      filter.push({
        terms: {
          skills: normalizedSkills,
        },
      });
    }

    if (level && level.trim() && level.trim() !== 'Tất cả cấp bậc') {
      const levelParts = level
        .split(',')
        .map((l) => l.trim())
        .filter(Boolean);

      const levelVariants = new Set<string>();

      const LEVEL_ALIAS_MAP: Record<string, string[]> = {
        intern: [
          'INTERN',
          'Intern',
          'intern',
          'Thực tập sinh',
          'Thực tập sinh (Intern)',
          'Thực tập',
        ],
        fresher: [
          'FRESHER',
          'Fresher',
          'fresher',
          'Mới đi làm (Fresher)',
          'Mới tốt nghiệp',
        ],
        junior: [
          'JUNIOR',
          'Junior',
          'junior',
          'Junior (1 - 2 năm)',
          'Nhân viên',
        ],
        middle: [
          'MIDDLE',
          'Middle',
          'middle',
          'Middle (2 - 4 năm)',
          'Chuyên viên',
        ],
        senior: [
          'SENIOR',
          'Senior',
          'senior',
          'Senior (4+ năm)',
          'Senior (5+ năm)',
          'Cao cấp',
        ],
        lead: [
          'LEAD',
          'Lead',
          'lead',
          'Trưởng nhóm',
          'Trưởng nhóm (Lead)',
          'Lead / Trưởng nhóm',
        ],
        manager: [
          'MANAGER',
          'Manager',
          'manager',
          'Quản lý',
          'Trưởng phòng',
          'Quản lý (Manager)',
          'Manager / Trưởng phòng',
        ],
        director: [
          'DIRECTOR',
          'Director',
          'director',
          'Giám đốc',
          'Director / Giám đốc',
        ],
      };

      for (const part of levelParts) {
        const lower = part.toLowerCase();
        levelVariants.add(part);
        levelVariants.add(part.toUpperCase());
        levelVariants.add(part.toLowerCase());
        levelVariants.add(
          part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
        );

        for (const [key, aliases] of Object.entries(LEVEL_ALIAS_MAP)) {
          if (
            lower.includes(key) ||
            aliases.some((a) => a.toLowerCase() === lower)
          ) {
            aliases.forEach((a) => levelVariants.add(a));
          }
        }
      }

      filter.push({
        terms: {
          level: Array.from(levelVariants),
        },
      });
    }

    if (negotiable === true) {
      filter.push({
        bool: {
          should: [
            { range: { salary: { lte: 0 } } },
            { bool: { must_not: { exists: { field: 'salary' } } } },
          ],
          minimum_should_match: 1,
        },
      });
    } else if (minSalary != null || maxSalary != null) {
      const salaryRange: any = {};
      if (minSalary != null) salaryRange.gte = Number(minSalary);
      if (maxSalary != null) salaryRange.lte = Number(maxSalary);
      filter.push({
        range: {
          salary: salaryRange,
        },
      });
    }

    if (isHot !== undefined) {
      if (Boolean(isHot)) {
        filter.push(this.buildActiveHotFilter(nowIso));
      } else {
        filter.push({
          bool: {
            should: [
              { term: { isHot: false } },
              { range: { boostExpiresAt: { lte: nowIso } } },
            ],
            minimum_should_match: 1,
          },
        });
      }
    }

    if (isFeatured !== undefined) {
      filter.push({
        term: {
          isFeatured: Boolean(isFeatured),
        },
      });
    }

    if (isUrgent !== undefined) {
      filter.push({
        term: {
          isUrgent: Boolean(isUrgent),
        },
      });
    }

    if (companyId && companyId.trim()) {
      filter.push({
        term: {
          'company._id': companyId.trim(),
        },
      });
    }

    // Determine Sort Order
    let esSort: any[] = [];
    if (sort === 'newest') {
      esSort = [
        { _score: { order: 'desc' } },
        { createdAt: { order: 'desc' } },
      ];
    } else if (sort === 'salary_desc') {
      esSort = [
        { salary: { order: 'desc', missing: '_last' } },
        { isHot: { order: 'desc' } },
        { _score: { order: 'desc' } },
      ];
    } else if (sort === 'salary_asc') {
      esSort = [
        { salary: { order: 'asc', missing: '_last' } },
        { isHot: { order: 'desc' } },
        { _score: { order: 'desc' } },
      ];
    } else {
      // 'relevance' (default)
      esSort = [
        { _score: { order: 'desc' } },
        { createdAt: { order: 'desc' } },
      ];
    }

    const executeSearch = async (keywordMode: 'strict' | 'fallback') => {
      const searchQuery = this.buildSearchQuery({
        filter,
        keyword: normalizedKeyword,
        keywordMode,
        sort,
        nowIso,
      });

      const response = await this.client.search({
        index: TALENTPULSE_JOBS_INDEX,
        from,
        size: limit,
        body: {
          query: searchQuery,
          sort: esSort,
        },
      });

      const hits = response.hits?.hits || [];
      const total =
        typeof response.hits?.total === 'number'
          ? response.hits.total
          : (response.hits?.total as any)?.value || 0;

      return { hits, total };
    };

    try {
      let { hits, total } = await executeSearch('strict');

      if (normalizedKeyword && total === 0) {
        ({ hits, total } = await executeSearch('fallback'));
      }

      const jobs = hits.map((h) => this.normalizeEsHit(h, nowMs));

      return {
        jobs,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      };
    } catch (err) {
      this.logger.error(`Error searching jobs in ES: ${err.message}`);
      return {
        jobs: [],
        total: 0,
        page,
        limit,
        totalPages: 0,
      };
    }
  }

  private buildSearchQuery(params: {
    filter: any[];
    keyword: string;
    keywordMode: 'strict' | 'fallback';
    sort: 'relevance' | 'newest' | 'salary_desc' | 'salary_asc';
    nowIso: string;
  }): any {
    const { filter, keyword, keywordMode, sort, nowIso } = params;
    const hasKeyword = keyword.length > 0;

    let must: any[] = [];
    let should: any[] = [];

    if (hasKeyword) {
      if (keywordMode === 'strict') {
        must = [
          {
            multi_match: {
              query: keyword,
              type: 'cross_fields',
              fields: [
                'name^4',
                'skills.text^3',
                'categories^2.5',
                'company.name^2',
              ],
              minimum_should_match: '2<75%',
            },
          },
        ];
        should = [
          {
            match_phrase: {
              name: {
                query: keyword,
                slop: 1,
                boost: 8.0,
              },
            },
          },
          {
            match: {
              name: {
                query: keyword,
                operator: 'and',
                boost: 5.0,
              },
            },
          },
          {
            match: {
              name: {
                query: keyword,
                boost: 3.0,
              },
            },
          },
          {
            match: {
              categories: {
                query: keyword,
                boost: 2.5,
              },
            },
          },
          {
            match: {
              'skills.text': {
                query: keyword,
                boost: 2.0,
              },
            },
          },
          {
            match: {
              'company.name': {
                query: keyword,
                boost: 1.5,
              },
            },
          },
          {
            match: {
              description: {
                query: keyword,
                boost: 0.3,
              },
            },
          },
        ];
      } else {
        must = [
          {
            bool: {
              should: [
                {
                  match: {
                    name: {
                      query: keyword,
                      boost: 4.0,
                      fuzziness: 'AUTO',
                    },
                  },
                },
                {
                  match: {
                    'name.autocomplete': {
                      query: keyword,
                      boost: 2.5,
                    },
                  },
                },
                {
                  match: {
                    'skills.text': {
                      query: keyword,
                      boost: 3.0,
                      fuzziness: 'AUTO',
                    },
                  },
                },
                {
                  match: {
                    categories: {
                      query: keyword,
                      boost: 2.5,
                      fuzziness: 'AUTO',
                    },
                  },
                },
                {
                  match: {
                    'company.name': {
                      query: keyword,
                      boost: 2.0,
                      fuzziness: 'AUTO',
                    },
                  },
                },
                {
                  match: {
                    description: {
                      query: keyword,
                      boost: 0.5,
                    },
                  },
                },
              ],
              minimum_should_match: 1,
            },
          },
        ];
      }
    }

    const baseBoolQuery: any = {
      bool: {
        filter,
        ...(must.length > 0 ? { must } : {}),
        ...(should.length > 0 ? { should } : {}),
      },
    };

    if (sort !== 'relevance' && sort !== 'newest') {
      return baseBoolQuery;
    }

    // In keyword search, scale relevance mildly for active HOT jobs instead of adding +50 flat weight
    // so irrelevant HOT jobs cannot outrank exact title matches.
    return {
      function_score: {
        query: baseBoolQuery,
        functions: [
          {
            filter: this.buildActiveHotFilter(nowIso),
            weight: hasKeyword ? 1.2 : 50,
          },
        ],
        score_mode: hasKeyword ? ('multiply' as const) : ('sum' as const),
        boost_mode: hasKeyword ? ('multiply' as const) : ('sum' as const),
      },
    };
  }

  /**
   * Lấy các việc làm tương tự / liên quan dựa trên skills, chức danh hoặc công ty
   */
  async getRelatedJobs(jobId: string, limit = 6): Promise<any[]> {
    try {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      let sourceJob: any = null;

      try {
        const doc = await this.client.get({
          index: TALENTPULSE_JOBS_INDEX,
          id: jobId,
        });
        if (doc?.found) {
          sourceJob = doc._source;
        }
      } catch {
        // Document not found in ES
      }

      const filter = this.buildActiveJobFilters(nowIso);
      const mustNot: any[] = [{ ids: { values: [jobId] } }];

      const should: any[] = [];

      if (sourceJob) {
        if (Array.isArray(sourceJob.skills) && sourceJob.skills.length > 0) {
          should.push({
            terms: {
              skills: sourceJob.skills.map((s: string) => s.toLowerCase()),
              boost: 4.0,
            },
          });
        }
        if (sourceJob.name) {
          should.push({
            match: {
              name: {
                query: sourceJob.name,
                boost: 3.0,
              },
            },
          });
        }
        if (sourceJob.company?._id) {
          should.push({
            term: {
              'company._id': {
                value: sourceJob.company._id,
                boost: 1.5,
              },
            },
          });
        }
      }

      const response = await this.client.search({
        index: TALENTPULSE_JOBS_INDEX,
        size: limit,
        body: {
          query: {
            bool: {
              filter,
              must_not: mustNot,
              should: should.length > 0 ? should : undefined,
              minimum_should_match: should.length > 0 ? 1 : 0,
            },
          },
          sort: [
            { _score: { order: 'desc' } },
            { createdAt: { order: 'desc' } },
          ],
        },
      });

      const hits = response.hits?.hits || [];
      return hits.map((h) => this.normalizeEsHit(h, nowMs));
    } catch (err) {
      this.logger.error(`Error fetching related jobs from ES: ${err.message}`);
      return [];
    }
  }

  /**
   * Gợi ý từ khóa autocomplete khi người dùng gõ tìm kiếm
   */
  async getSearchSuggestions(query: string, limit = 8): Promise<string[]> {
    if (!query || query.trim().length < 2) return [];
    try {
      const q = query.trim();
      const normalizedQuery = normalizeVietnameseText(q);
      const nowIso = new Date().toISOString();
      const response = await this.client.search({
        index: TALENTPULSE_JOBS_INDEX,
        size: limit * 2,
        body: {
          _source: ['name', 'skills'],
          query: {
            bool: {
              filter: this.buildActiveJobFilters(nowIso),
              should: [
                { match_phrase_prefix: { name: { query: q, boost: 3.0 } } },
                { match: { 'name.autocomplete': { query: q, boost: 2.0 } } },
                { match: { 'skills.text': { query: q, boost: 2.5 } } },
              ],
              minimum_should_match: 1,
            },
          },
        },
      });

      const suggestions = new Set<string>();
      const hits = response.hits?.hits || [];

      for (const hit of hits) {
        const source = hit._source as any;
        if (
          source?.name &&
          normalizeVietnameseText(source.name).includes(normalizedQuery)
        ) {
          suggestions.add(source.name);
        }
        if (Array.isArray(source?.skills)) {
          for (const s of source.skills) {
            if (
              typeof s === 'string' &&
              normalizeVietnameseText(s).includes(normalizedQuery)
            ) {
              suggestions.add(s);
            }
          }
        }
        if (suggestions.size >= limit) break;
      }

      return Array.from(suggestions).slice(0, limit);
    } catch (err) {
      this.logger.error(`Error fetching suggestions from ES: ${err.message}`);
      return [];
    }
  }
}

const VIETNAM_CITY_ALIASES: Array<{
  canonical: string;
  pattern: RegExp;
  variants: string[];
}> = [
  {
    canonical: 'Hà Nội',
    pattern: /h[àa]\s*n[ộo]i|hano[iï]+|\bhn\b/i,
    variants: [
      'Hà Nội',
      'Hanoi',
      'Hanoiï',
      'HN',
      'Ba Đình',
      'Hoàn Kiếm',
      'Tây Hồ',
      'Long Biên',
      'Cầu Giấy',
      'Đống Đa',
      'Hai Bà Trưng',
      'Hoàng Mai',
      'Thanh Xuân',
      'Nam Từ Liêm',
      'Bắc Từ Liêm',
      'Hà Đông',
      'Gia Lâm',
      'Đông Anh',
      'Thanh Trì',
      'Hoài Đức',
      'Thạch Thất',
      'Hòa Lạc',
      'Mê Linh',
      'Sóc Sơn',
      'Sơn Tây',
    ],
  },
  {
    canonical: 'Hồ Chí Minh',
    pattern: /h[ồo]\s*ch[íi]\s*minh|s[àa]i\s*g[òo]n|saigon|tphcm|\bhcm\b|hcmc/i,
    variants: [
      'Hồ Chí Minh',
      'TP. Hồ Chí Minh',
      'TP Hồ Chí Minh',
      'TPHCM',
      'HCM',
      'Sài Gòn',
      'Saigon',
      'Thủ Đức',
      'Bình Thạnh',
      'Gò Vấp',
      'Tân Bình',
      'Tân Phú',
      'Phú Nhuận',
      'Bình Tân',
      'Quận 1',
      'Quận 2',
      'Quận 3',
      'Quận 4',
      'Quận 5',
      'Quận 6',
      'Quận 7',
      'Quận 8',
      'Quận 9',
      'Quận 10',
      'Quận 11',
      'Quận 12',
      'Nhà Bè',
      'Bình Chánh',
      'Hóc Môn',
    ],
  },
  {
    canonical: 'Đà Nẵng',
    pattern: /[đd][àa]\s*n[ẵa]ng|danang/i,
    variants: [
      'Đà Nẵng',
      'Da Nang',
      'Danang',
      'Hải Châu',
      'Thanh Khê',
      'Sơn Trà',
      'Ngũ Hành Sơn',
      'Liên Chiểu',
      'Cẩm Lệ',
      'Hòa Vang',
    ],
  },
  {
    canonical: 'Hải Phòng',
    pattern: /h[ảa]i\s*ph[òo]ng|haiphong/i,
    variants: ['Hải Phòng', 'Hai Phong', 'Hồng Bàng', 'Ngô Quyền', 'Lê Chân', 'Hải An', 'Thủy Nguyên'],
  },
  {
    canonical: 'Cần Thơ',
    pattern: /c[ầa]n\s*th[ơo]|cantho/i,
    variants: ['Cần Thơ', 'Can Tho', 'Ninh Kiều', 'Cái Răng', 'Bình Thủy'],
  },
  {
    canonical: 'Bình Dương',
    pattern: /b[ìi]nh\s*d[ươu][ơo]ng/i,
    variants: ['Bình Dương', 'Thủ Dầu Một', 'Dĩ An', 'Thuận An', 'Tân Uyên', 'Bến Cát'],
  },
  {
    canonical: 'Đồng Nai',
    pattern: /[đd][ồo]ng\s*nai/i,
    variants: ['Đồng Nai', 'Biên Hòa', 'Long Thành', 'Nhơn Trạch', 'Trảng Bom'],
  },
  {
    canonical: 'Bắc Ninh',
    pattern: /b[ắa]c\s*ninh/i,
    variants: ['Bắc Ninh', 'Từ Sơn', 'Yên Phong', 'Quế Võ', 'Tiên Du'],
  },
];

function normalizeVietnameseText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function candidateCandidateSkillsToQuery(skills: string[]): string {
  return skills.join(' ');
}

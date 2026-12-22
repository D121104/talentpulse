import { getMetadataArgsStorage } from 'typeorm';
import {
  assertGroundedCVFacts,
  buildMatchingCVEvidence,
  matchingGroundedCVFacts,
  validateMatchRequest,
  validateParseResponse,
} from '../../src/ai-matching/ai-service.match-parse';
import { UserCV } from '../../src/usercvs/entities/usercv.entity';
import { onlineCvGroundedFacts } from '../../src/online-cvs/online-cv-snapshot.utils';
import { PersistGroundedCvFacts20261222160000 } from '../../src/database/migrations/20261222160000-PersistGroundedCvFacts';

const fact = {
  kind: 'skill' as const,
  value: 'TypeScript',
  excerpt: 'Uses TypeScript',
};

describe('grounded CV fact boundary', () => {
  it('requires exact source quotes and bounded professional facts', () => {
    expect(() =>
      assertGroundedCVFacts([fact], 'Uses TypeScript'),
    ).not.toThrow();
    for (const invalid of [
      { ...fact, excerpt: 'uses TypeScript' },
      { ...fact, value: 'typescript' },
      { ...fact, kind: 'age' },
      { ...fact, value: 'x'.repeat(101) },
      { ...fact, excerpt: 'x'.repeat(501) },
      { ...fact, value: ' ' },
      { ...fact, provider_payload: {} },
    ])
      expect(() =>
        assertGroundedCVFacts([invalid], 'Uses TypeScript'),
      ).toThrow();
    expect(() =>
      assertGroundedCVFacts(Array(61).fill(fact), fact.excerpt),
    ).toThrow();
  });

  it('validates parse response facts against extracted text', () => {
    const request = {
      cv_id: '00000000-0000-4000-8000-000000000001',
      filename: 'cv.pdf',
      media_type: 'application/pdf' as const,
      content_base64: 'YWJj',
      content_version: 1,
    };
    const response = {
      cv_id: request.cv_id,
      content_version: 1,
      media_type: request.media_type,
      content_sha256: 'a'.repeat(64),
      extracted_text: fact.excerpt,
      text_char_count: fact.excerpt.length,
      parser_version: 'test',
      grounded_facts: [fact],
    };
    expect(validateParseResponse(response, request).grounded_facts).toEqual([
      fact,
    ]);
    expect(() =>
      validateParseResponse(
        { ...response, grounded_facts: [{ ...fact, excerpt: 'Invented' }] },
        request,
      ),
    ).toThrow();
  });

  it('rejects mismatched matching quotes before sending to AI', () => {
    expect(() =>
      validateMatchRequest({
        identity: {},
        cv_id: '00000000-0000-4000-8000-000000000001',
        job_id: '00000000-0000-4000-8000-000000000002',
        evidence_input: {
          cv_text: 'Different source',
          jd_text: '',
          cv_facts: [fact],
        },
      } as never),
    ).toThrow('Invalid grounded CV facts');
  });

  it('filters quotes removed by redaction while preserving authoritative empty facts', () => {
    expect(matchingGroundedCVFacts([fact], fact.excerpt)).toEqual([fact]);
    expect(matchingGroundedCVFacts([fact], '')).toEqual([]);
    expect(matchingGroundedCVFacts(null, '')).toBeUndefined();
  });

  it('sends only persisted fact excerpts for parsed CVs and minimizes legacy text', () => {
    const parsed = buildMatchingCVEvidence(
      [fact],
      'Full raw CV text that does not need to leave the backend',
    );
    expect(parsed).toEqual({ cv_text: fact.excerpt, cv_facts: [fact] });
    expect(buildMatchingCVEvidence([], 'Raw CV text')).toEqual({
      cv_text: '',
      cv_facts: [],
    });
    expect(
      buildMatchingCVEvidence(null, 'Phone: 555 123 4567\nUses TypeScript'),
    ).toEqual({ cv_text: 'Uses TypeScript' });
  });

  it('derives online facts only from explicit structured literals in evidence', () => {
    expect(
      onlineCvGroundedFacts(
        {
          skills: [
            { name: 'TypeScript', description: '' },
            { name: 'Invented', description: '' },
          ],
        },
        fact.excerpt,
      ),
    ).toEqual([{ kind: 'skill', value: 'TypeScript', excerpt: 'TypeScript' }]);
    expect(onlineCvGroundedFacts({ skills: [] }, fact.excerpt)).toBeUndefined();
  });

  it('hides facts from ordinary repository reads', () => {
    const column = getMetadataArgsStorage().columns.find(
      (item) => item.target === UserCV && item.propertyName === 'groundedFacts',
    );
    expect(column?.options).toMatchObject({
      type: 'jsonb',
      select: false,
      nullable: true,
    });
  });

  it('adds and removes only the nullable facts column', async () => {
    const runner = { query: jest.fn().mockResolvedValue(undefined) };
    const migration = new PersistGroundedCvFacts20261222160000();
    await migration.up(runner as never);
    await migration.down(runner as never);
    expect(runner.query.mock.calls).toEqual([
      [
        'ALTER TABLE "user_cvs" ADD COLUMN IF NOT EXISTS "groundedFacts" jsonb NULL',
      ],
      ['ALTER TABLE "user_cvs" DROP COLUMN IF EXISTS "groundedFacts"'],
    ]);
  });
});

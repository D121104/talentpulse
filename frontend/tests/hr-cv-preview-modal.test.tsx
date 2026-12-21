import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  buildCvPreviewSrc,
  CvDocumentPreviewPane,
  isPreviewableCvUrl,
} from '../src/pages/employer/components/CvDocumentPreviewPane';
import { CandidateManagementTab } from '../src/pages/employer/tabs/CandidateManagementTab';
import { employerApi } from '../src/lib/employerApi';
import { vi as viDict } from '../src/i18n/vi';

function lookupKey(obj: Record<string, any>, path: string): string | undefined {
  const parts = path.split('.');
  let cur: any = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => lookupKey(viDict as any, key) ?? key,
    i18n: { resolvedLanguage: 'vi' },
  }),
}));

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'hr-1', name: 'HR Manager', email: 'hr@talentpulse.vn', role: 'HR' },
    accessToken: 'token-123',
    status: 'authenticated',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

describe('HR Candidate CV Detail Modal & Full-Height PDF Preview', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds PDF preview URLs with FitH while preserving signed queries and non-PDF formats', () => {
    expect(isPreviewableCvUrl('https://cdn.example.com/cv.pdf?token=abc')).toBe(true);
    expect(isPreviewableCvUrl('')).toBe(false);

    expect(
      buildCvPreviewSrc('https://cdn.example.com/cv.pdf?token=abc', 'pdf'),
    ).toBe('https://cdn.example.com/cv.pdf?token=abc#view=FitH&navpanes=0');

    expect(
      buildCvPreviewSrc('https://cdn.example.com/cv.pdf#page=2', 'pdf'),
    ).toBe('https://cdn.example.com/cv.pdf#page=2');

    expect(
      buildCvPreviewSrc('https://cdn.example.com/cv.docx', 'docx'),
    ).toBe('https://cdn.example.com/cv.docx');
  });

  it('renders the open-CV link above the full-height PDF preview iframe', () => {
    render(
      <CvDocumentPreviewPane
        title="CV - Nguyen Van A"
        subtitle="Tài liệu PDF"
        url="https://cdn.example.com/cv-a.pdf"
        fileType="pdf"
        openLabel="Mở tệp CV"
      />,
    );

    const openLink = screen.getByRole('link', { name: /Mở tệp CV/i });
    expect(openLink.getAttribute('href')).toBe('https://cdn.example.com/cv-a.pdf');

    const iframe = screen.getByTitle('CV - Nguyen Van A');
    expect(iframe.getAttribute('src')).toBe(
      'https://cdn.example.com/cv-a.pdf#view=FitH&navpanes=0',
    );
    expect(iframe.className).toContain('lg:h-full');
    expect(iframe.className).toContain('w-full');
  });

  it('opens an enlarged 2-column candidate detail modal with full right-half PDF preview', async () => {
    vi.spyOn(employerApi, 'getHrJobs').mockResolvedValue({
      meta: { current: 1, pageSize: 100, pages: 1, total: 1 },
      result: [
        {
          _id: 'job-1',
          name: 'Frontend Engineer (React / TypeScript)',
          salary: 28000000,
          level: 'MIDDLE',
          location: 'Hà Nội',
          isActive: true,
        } as any,
      ],
    });
    vi.spyOn(employerApi, 'getApplications').mockResolvedValue({
      meta: { current: 1, pageSize: 50, pages: 1, total: 1 },
      result: [
        {
          _id: 'app-1',
          status: 'REVIEWING',
          aiRankingConsentGranted: true,
          aiScore: { status: 'COMPLETED', overallScore: 0.85 },
          createdAt: '2026-12-21T00:00:00.000Z',
          jobId: {
            _id: 'job-1',
            name: 'Frontend Engineer (React / TypeScript)',
            salary: 28000000,
            level: 'MIDDLE',
            location: 'Hà Nội',
            workingModel: 'Onsite',
          },
          userId: {
            _id: 'cand-1',
            name: 'Trần Quốc An',
            email: 'candidate.pro1@talentpulse.vn',
            gender: 'male',
            age: 26,
            address: 'Cầu Giấy, Hà Nội',
          },
          cvId: {
            _id: 'cv-1',
            title: 'CV_Frontend_React',
            url: 'https://cdn.example.com/cv-an.pdf',
            fileType: 'pdf',
            skills: ['React', 'TypeScript'],
            experience: ['2 năm làm Frontend Engineer'],
          },
        } as any,
      ],
    });

    render(
      <MemoryRouter>
        <CandidateManagementTab
          company={{ _id: 'comp-1', name: 'Viettel Solutions' }}
          hasCompany={true}
          accessToken="token-123"
          onRefreshStats={vi.fn(async () => undefined)}
        />
      </MemoryRouter>,
    );

    const candidateRowCell = await screen.findByText('Trần Quốc An');
    fireEvent.click(candidateRowCell);

    const openCvLink = await screen.findByRole('link', { name: /Mở tệp CV/i });
    expect(openCvLink.getAttribute('href')).toBe('https://cdn.example.com/cv-an.pdf');

    const iframe = screen.getByTitle('CV_Frontend_React');
    expect(iframe.getAttribute('src')).toBe(
      'https://cdn.example.com/cv-an.pdf#view=FitH&navpanes=0',
    );
    expect(iframe.className).toContain('lg:h-full');

    const modalCard = iframe.closest('[class*="xl:max-w-[1440px]"]');
    expect(modalCard).toBeTruthy();
    expect(modalCard?.className).toContain('lg:h-[92vh]');
    expect(screen.getByText('2 năm làm Frontend Engineer')).toBeTruthy();
  });
});

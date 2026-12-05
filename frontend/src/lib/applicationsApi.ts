import { apiRequest } from './api';

export interface CreateApplicationInput {
  cvId: string;
  jobId: string;
  companyId: string;
  coverLetter?: string;
  aiRankingConsent?: boolean;
}

export interface WithdrawApplicationInput {
  reason?: string;
  expectedVersion?: number;
}

export const applicationsApi = {
  withdraw: (
    id: string,
    accessToken: string,
    options?: WithdrawApplicationInput,
  ) =>
    apiRequest(`/applications/${id}/withdraw`, {
      method: 'POST',
      body: options || {},
      accessToken,
    }),
  remind: (id: string, accessToken: string) =>
    apiRequest(`/applications/${id}/remind`, {
      method: 'POST',
      accessToken,
    }),
  create: (input: CreateApplicationInput, accessToken: string) =>
    apiRequest<{ _id: string; createdAt: string }>('/applications', {
      method: 'POST',
      body: input,
      accessToken,
    }),
  mine: <T = unknown>(accessToken: string) =>
    apiRequest<T[]>('/applications/my-applications', { accessToken }),
};

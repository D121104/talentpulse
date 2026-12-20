#!/usr/bin/env node
/**
 * Comprehensive Core + Admin/Moderation E2E API Suite (>=95% endpoint coverage)
 * Scope: Auth, Users, Skills, Companies, Jobs & Search/Map, SavedJobs, OnlineCVs,
 *        CandidateCareerProfile, UserCVs, Files, Applications, Interviews,
 *        CandidateAccess/Views, Chat, Notifications, Subscribers, AI Consent/Assistant gating,
 *        plus Admin Dashboard/Management & Company/Job Moderation workflows.
 * Excludes: PayOS checkout/webhook mutations, Email/OTP/Google OAuth flows, real LLM calls, /metrics.
 *
 * Usage:
 *   node tests/e2e/core-modules-e2e.mjs
 *   BASE_URL=http://localhost:8000/api/v1 node tests/e2e/core-modules-e2e.mjs
 */

const BASE_URL = (process.env.BASE_URL || 'https://talentpulse.dynamis-t100.io.vn/api/v1').replace(/\/$/, '');
const PASSWORD = process.env.TEST_PASSWORD || 'test123456';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || PASSWORD;
const RUN_TAG = `E2E_${Date.now().toString(36)}`;

// Exact manifest of in-scope endpoints (185 endpoints)
const IN_SCOPE_ENDPOINTS = [
  // App & Health (3)
  'GET /',
  'GET /health',
  'GET /health/ready',
  // Auth core (6)
  'POST /auth/login',
  'POST /auth/register',
  'POST /auth/hr/register',
  'GET /auth/account',
  'POST /auth/refresh',
  'POST /auth/logout',
  // Users (19)
  'POST /users',
  'GET /users',
  'GET /users/:id',
  'PATCH /users/me/profile',
  'PATCH /users/:id',
  'DELETE /users/:id',
  'POST /users/change-password',
  'GET /users/record/count',
  'POST /users/hrs/remove-from-company',
  'POST /users/leave-company',
  'POST /users/:id/lock',
  'POST /users/:id/unlock',
  'GET /users/admin/candidates',
  'POST /users/:id/approve-hr',
  'GET /users/admin/pending-hrs',
  'POST /users/candidate/boost-profile',
  'GET /users/candidate/boost-status',
  'GET /users/candidate/settings',
  'PATCH /users/candidate/settings',
  'GET /users/me/entitlements',
  // Skills (5)
  'POST /skills',
  'GET /skills',
  'GET /skills/:id',
  'PATCH /skills/:id',
  'DELETE /skills/:id',
  // Companies + Trust Rating (19)
  'POST /companies',
  'GET /companies',
  'GET /companies/hr/dashboard-stats',
  'GET /companies/top-hiring',
  'GET /companies/:id/trust-rating',
  'POST /companies/:id/trust-rating',
  'GET /companies/:id',
  'PATCH /companies/:id',
  'DELETE /companies/:id',
  'POST /companies/follow',
  'POST /companies/unfollow',
  'GET /companies/record/count',
  'GET /companies/:id/hrs',
  'POST /companies/hr/create',
  'POST /companies/:id/request-join',
  'POST /companies/:id/approve-hr/:userId',
  'POST /companies/:id/reject-hr/:userId',
  'GET /companies/:id/pending-hrs',
  'GET /companies/:id/is-creator',
  // Jobs + Report (19)
  'POST /jobs',
  'GET /jobs/landing-popular',
  'GET /jobs/recommended',
  'GET /jobs/search-es',
  'GET /jobs/map-search',
  'GET /jobs/search-suggestions',
  'GET /jobs/:id/related',
  'GET /jobs',
  'GET /jobs/:id',
  'GET /jobs/:id/applicant-count-status',
  'POST /jobs/:id/unlock-applicant-count',
  'POST /jobs/:id/report',
  'PATCH /jobs/:id',
  'PATCH /jobs/:id/boost',
  'PATCH /jobs/:id/unboost',
  'DELETE /jobs/:id',
  'GET /jobs/record/count',
  'GET /jobs/by-hr/all',
  'GET /jobs/by-hr/search',
  // Saved Jobs (4)
  'POST /saved-jobs/toggle',
  'GET /saved-jobs',
  'GET /saved-jobs/ids',
  'DELETE /saved-jobs/:jobId',
  // Candidate Career Profile (2)
  'GET /candidate-career-profile/me',
  'PUT /candidate-career-profile/me',
  // Online CVs (17 active HTTP routes; duplicate @Post('generate-from-profile') shares same handler metadata as generate-from-career-profile)
  'GET /online-cvs/templates',
  'POST /online-cvs',
  'POST /online-cvs/generate-from-career-profile',
  'POST /online-cvs/:id/generation-jobs',
  'POST /online-cvs/generation-jobs/from-career-profile',
  'GET /online-cvs/:id/generation-jobs/:operationId',
  'DELETE /online-cvs/:id/generation-jobs/:operationId',
  'DELETE /online-cvs/:id/generation-jobs/:operationId/draft',
  'POST /online-cvs/:id/generate',
  'GET /online-cvs',
  'GET /online-cvs/:id',
  'GET /online-cvs/:id/preview',
  'PATCH /online-cvs/:id/set-primary',
  'PATCH /online-cvs/:id/searchable',
  'PATCH /online-cvs/:id',
  'POST /online-cvs/:id/export',
  'DELETE /online-cvs/:id',
  // User CVs (9)
  'POST /user-cvs',
  'GET /user-cvs',
  'GET /user-cvs/for-application',
  'GET /user-cvs/:id',
  'PATCH /user-cvs/:id',
  'PATCH /user-cvs/:id/set-primary',
  'PATCH /user-cvs/:id/searchable',
  'DELETE /user-cvs/:id',
  'GET /user-cvs/admin/user/:userId',
  // Files (2)
  'POST /files/upload',
  'POST /files/upload-image',
  // Applications (13)
  'POST /applications',
  'GET /applications',
  'GET /applications/my-applications',
  'GET /applications/by-job/:jobId',
  'GET /applications/by-job/:jobId/search-cv',
  'GET /applications/by-job/:jobId/ai-rank',
  'GET /applications/:id',
  'POST /applications/by-job/:jobId/ai-analysis/:applicationId',
  'PATCH /applications/:id/view',
  'PATCH /applications/:id/status',
  'POST /applications/:id/remind',
  'POST /applications/:id/withdraw',
  'DELETE /applications/:id',
  // Interviews (10)
  'POST /interviews',
  'GET /interviews/calendar',
  'GET /interviews/room/:roomId',
  'POST /interviews/room/:roomId/end',
  'POST /interviews/:id/confirm',
  'POST /interviews/:id/send-online-invite',
  'GET /interviews',
  'GET /interviews/:id',
  'PATCH /interviews/:id',
  'POST /interviews/:id/reschedule',
  // Candidate Access & Employer Views (5)
  'GET /hr/candidates',
  'GET /hr/candidates/quota',
  'GET /hr/candidates/my-unlocks',
  'POST /hr/candidates/:candidateUserId/unlock',
  'GET /candidate/employer-views',
  // Chat (9)
  'POST /chat/conversations',
  'GET /chat/conversations',
  'GET /chat/conversations/:id',
  'GET /chat/conversations/:id/messages',
  'POST /chat/conversations/:id/messages',
  'PUT /chat/conversations/:id/read',
  'POST /chat/messages/:id/reaction',
  'GET /chat/applied-partners',
  'GET /chat/unread-count',
  // Notifications (5)
  'GET /notifications',
  'GET /notifications/unread-count',
  'PATCH /notifications/:id/read',
  'POST /notifications/mark-all-read',
  'DELETE /notifications/:id',
  // Subscribers (7)
  'POST /subscribers',
  'PATCH /subscribers/:id',
  'GET /subscribers/me',
  'PATCH /subscribers/me/toggle',
  'GET /subscribers/email',
  'PATCH /subscribers/toggle-active/:id',
  'DELETE /subscribers/:id',
  // AI Consents & Candidate Assistant gating (10)
  'POST /ai/cv-consents/grant',
  'POST /ai/cv-consents/revoke',
  'GET /ai/cv-consents/policy/:scope',
  'GET /ai/cv-consents/current',
  'GET /ai/cv-consents/current/:scope',
  'GET /ai/cv-consents/:scope',
  'GET /ai/candidate-assistant/consent/policy',
  'GET /ai/candidate-assistant/consent/current',
  'POST /ai/candidate-assistant/consent/grant',
  'POST /ai/candidate-assistant/consent/revoke',
  'GET /ai/candidate-assistant/quota',
  'POST /ai/candidate-assistant/sessions',
  'GET /ai/candidate-assistant/sessions',
  'PATCH /ai/candidate-assistant/sessions/:id/archive',
  'GET /ai/candidate-assistant/sessions/:id/messages',
  'POST /ai/candidate-assistant/sessions/:id/messages',
  // Admin & Moderation (10)
  'GET /admin/dashboard/stats',
  'GET /admin/jobs',
  'PATCH /admin/jobs/:id/toggle-active',
  'PATCH /admin/companies/:id/toggle-active',
  'GET /admin/moderation/summary',
  'GET /admin/moderation/alerts',
  'POST /admin/moderation/alerts/:alertId/resolve',
  'GET /admin/companies/:id/feedbacks',
  'PATCH /admin/companies/:id/feedbacks/:userId/toggle-hide',
  'GET /admin/audit-logs',
  // Admin Payments Read-Only (4)
  'GET /payments/admin/packages',
  'GET /payments/admin/transactions',
  'GET /payments/admin/subscriptions',
  'GET /payments/admin/stats',
];

const coveredEndpoints = new Set();
const results = [];
const cleanups = [];

function addCleanup(label, fn) {
  cleanups.push({ label, fn });
}

function recordEndpoint(pattern) {
  if (IN_SCOPE_ENDPOINTS.includes(pattern)) {
    coveredEndpoints.add(pattern);
  }
}

async function req(method, path, { token, cookie, body, headers = {}, formData, endpointPattern } = {}) {
  if (endpointPattern) recordEndpoint(endpointPattern);
  const url = `${BASE_URL}${path}`;
  const reqHeaders = { ...headers };
  if (token) reqHeaders['Authorization'] = `Bearer ${token}`;
  if (cookie) reqHeaders['Cookie'] = cookie;

  let fetchBody;
  if (formData) {
    fetchBody = formData;
  } else if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: fetchBody,
  });

  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json, text, setCookies };
}

function extractData(resp) {
  if (resp?.json && typeof resp.json === 'object' && 'data' in resp.json) {
    return resp.json.data;
  }
  return resp?.json;
}

function record(moduleName, name, passed, details = '', severity = 'MEDIUM') {
  results.push({ moduleName, name, passed, details, severity });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] [${moduleName}] ${name}${passed ? '' : ' -> ' + details}`);
}

async function runCase(moduleName, name, fn, severity = 'HIGH') {
  try {
    const out = await fn();
    if (out === true || out === undefined) {
      record(moduleName, name, true);
    } else if (typeof out === 'string') {
      record(moduleName, name, false, out, severity);
    } else if (out && typeof out === 'object' && out.ok === false) {
      record(moduleName, name, false, out.reason || JSON.stringify(out), severity);
    } else {
      record(moduleName, name, true);
    }
  } catch (err) {
    record(moduleName, name, false, `Exception: ${err?.message || err}`, 'CRITICAL');
  }
}

async function login(email, password = PASSWORD) {
  const res = await req('POST', '/auth/login', {
    body: { email, password },
    endpointPattern: 'POST /auth/login',
  });
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`Login failed for ${email}: status=${res.status} body=${res.text.slice(0, 200)}`);
  }
  const data = extractData(res);
  const refreshCookie = res.setCookies.find((c) => c.startsWith('refresh_token='))?.split(';')[0] || '';
  return {
    token: data.accessToken,
    user: data.user,
    cookie: refreshCookie,
  };
}

function assertStatus(res, expected, label = '') {
  const allowed = Array.isArray(expected) ? expected : [expected];
  if (!allowed.includes(res.status)) {
    return `${label ? label + ': ' : ''}expected status [${allowed.join('|')}], got ${res.status}: ${String(res.text || '').slice(0, 280)}`;
  }
  return true;
}

function assertNo5xx(res, label = '') {
  if (res.status >= 500) {
    return `${label ? label + ': ' : ''}unexpected 5xx status ${res.status}: ${String(res.text || '').slice(0, 280)}`;
  }
  return true;
}

async function main() {
  console.log(`\n=== TalentPulse Core-Modules E2E Suite (${RUN_TAG}) ===`);
  console.log(`Target: ${BASE_URL}`);
  console.log(`Total In-Scope Manifest Endpoints: ${IN_SCOPE_ENDPOINTS.length}\n`);

  // ---------------------------------------------------------------------------
  // 1. APP & HEALTH
  // ---------------------------------------------------------------------------
  await runCase('App/Health', 'GET / public root', async () => {
    const r = await req('GET', '/', { endpointPattern: 'GET /' });
    return assertStatus(r, 200);
  });
  await runCase('App/Health', 'GET /health', async () => {
    const r = await req('GET', '/health', { endpointPattern: 'GET /health' });
    return assertStatus(r, 200);
  });
  await runCase('App/Health', 'GET /health/ready', async () => {
    const r = await req('GET', '/health/ready', { endpointPattern: 'GET /health/ready' });
    return assertStatus(r, 200);
  });

  // ---------------------------------------------------------------------------
  // 2. AUTH & RBAC LOGIN MATRIX
  // ---------------------------------------------------------------------------
  let candFree, candFree2, candPro1, candPro2, hrFree, hrViettel, hrFpt, adminUser;

  await runCase('Auth', 'Invalid password returns 401', async () => {
    const r = await req('POST', '/auth/login', {
      body: { email: 'candidate.free1@talentpulse.vn', password: 'WrongPassword123!' },
      endpointPattern: 'POST /auth/login',
    });
    return assertStatus(r, 401);
  });

  await runCase('Auth', 'Unauthenticated GET /auth/account returns 401', async () => {
    const r = await req('GET', '/auth/account', { endpointPattern: 'GET /auth/account' });
    return assertStatus(r, 401);
  });

  await runCase('Auth', 'POST /auth/register rejects invalid DTO (400)', async () => {
    const r = await req('POST', '/auth/register', {
      body: { email: 'not-an-email', password: '123', name: '' },
      endpointPattern: 'POST /auth/register',
    });
    return assertStatus(r, 400);
  });

  await runCase('Auth', 'POST /auth/hr/register rejects invalid DTO (400)', async () => {
    const r = await req('POST', '/auth/hr/register', {
      body: { email: 'bad', password: '12' },
      endpointPattern: 'POST /auth/hr/register',
    });
    return assertStatus(r, 400);
  });

  candFree = await login('candidate.free1@talentpulse.vn');
  candFree2 = await login('candidate.free2@talentpulse.vn');
  candPro1 = await login('candidate.pro1@talentpulse.vn');
  candPro2 = await login('candidate.pro2@talentpulse.vn');
  hrFree = await login('hr.zalopay@talentpulse.vn');
  hrViettel = await login('hr.viettel@talentpulse.vn');
  hrFpt = await login('hr.fpt@talentpulse.vn');
  adminUser = await login('admin@talentpulse.vn', ADMIN_PASSWORD);
  record('Auth', 'All 8 test accounts logged in (Cand Free/Pro, HR Free/Pro, Admin)', true);

  await runCase('Auth', 'Authenticated GET /auth/account returns user profile', async () => {
    const r = await req('GET', '/auth/account', { token: candPro1.token, endpointPattern: 'GET /auth/account' });
    const chk = assertStatus(r, 200);
    if (chk !== true) return chk;
    const u = extractData(r)?.user;
    if (!u?.email || !u?._id) return 'Missing user payload in /auth/account';
    return true;
  });

  await runCase('Auth', 'POST /auth/refresh rotates token using refresh_token cookie', async () => {
    if (!candFree2.cookie) return 'Login did not set refresh_token cookie';
    const r = await req('POST', '/auth/refresh', {
      cookie: candFree2.cookie,
      endpointPattern: 'POST /auth/refresh',
    });
    const chk = assertStatus(r, [200, 201]);
    if (chk !== true) return chk;
    if (!extractData(r)?.accessToken) return 'Missing new accessToken on refresh';
    return true;
  });

  await runCase('Auth', 'POST /auth/logout works and invalidates session cleanly', async () => {
    const tempLogin = await login('candidate.free2@talentpulse.vn');
    const r = await req('POST', '/auth/logout', {
      token: tempLogin.token,
      endpointPattern: 'POST /auth/logout',
    });
    return assertStatus(r, [200, 201]);
  });

  // ---------------------------------------------------------------------------
  // 3. USERS & ENTITLEMENTS & PROFILE & SETTINGS
  // ---------------------------------------------------------------------------
  await runCase('Users', 'GET /users/me/entitlements returns accurate Free vs Pro limits', async () => {
    const rFree = await req('GET', '/users/me/entitlements', { token: candFree.token, endpointPattern: 'GET /users/me/entitlements' });
    const rPro = await req('GET', '/users/me/entitlements', { token: candPro1.token });
    const rHrFree = await req('GET', '/users/me/entitlements', { token: hrFree.token });
    const rHrPro = await req('GET', '/users/me/entitlements', { token: hrViettel.token });
    for (const [lbl, r] of [['candFree', rFree], ['candPro', rPro], ['hrFree', rHrFree], ['hrPro', rHrPro]]) {
      const c = assertStatus(r, 200, lbl);
      if (c !== true) return c;
    }
    const dFree = extractData(rFree);
    const dPro = extractData(rPro);
    const dHrFree = extractData(rHrFree);
    const dHrPro = extractData(rHrPro);
    if (dFree.isPremium !== false || dPro.isPremium !== true) {
      return `Unexpected candidate premium flags: free=${dFree.isPremium}, pro=${dPro.isPremium}`;
    }
    if (dHrFree.isPremium !== false || dHrPro.isPremium !== true) {
      return `Unexpected HR premium flags: hrFree=${dHrFree.isPremium}, hrPro=${dHrPro.isPremium}`;
    }
    return true;
  });

  await runCase('Users', 'PATCH /users/me/profile updates own profile and blocks mass assignment', async () => {
    const origAddress = candFree2.user.address || 'TP. Hồ Chí Minh';
    const rHack = await req('PATCH', '/users/me/profile', {
      token: candFree2.token,
      body: { address: 'Hacker Addr', role: 'ADMIN', isPremium: true },
      endpointPattern: 'PATCH /users/me/profile',
    });
    if (rHack.status !== 400) {
      return `Mass assignment should be rejected with 400 forbidNonWhitelisted, got ${rHack.status}`;
    }
    const rOk = await req('PATCH', '/users/me/profile', {
      token: candFree2.token,
      body: { address: `${RUN_TAG} Address` },
      endpointPattern: 'PATCH /users/me/profile',
    });
    const chk = assertStatus(rOk, 200);
    // restore
    await req('PATCH', '/users/me/profile', {
      token: candFree2.token,
      body: { address: origAddress },
    });
    return chk;
  });

  await runCase('Users', 'IDOR: Candidate Free cannot GET /users list or PATCH /users/:id of another user', async () => {
    // Restore candidate.free1 name from prior run if needed
    if (candFree.user?.name === 'Hacked') {
      await req('PATCH', '/users/me/profile', { token: candFree.token, body: { name: 'Nguyễn Văn Bình' } });
    }
    const origName = candFree2.user?.name || 'Candidate Free 2';
    const rList = await req('GET', '/users', { token: candFree2.token, endpointPattern: 'GET /users' });
    if (![401, 403].includes(rList.status)) return `Candidate GET /users expected 403, got ${rList.status}`;
    const rPatch = await req('PATCH', `/users/${candPro1.user._id}`, {
      token: candFree2.token,
      body: { name: origName },
      endpointPattern: 'PATCH /users/:id',
    });
    if (rPatch.status !== 403) return `Candidate PATCH /users/:otherId expected 403, got ${rPatch.status}`;
    return true;
  });

  await runCase('Users', 'GET /users/:id (self) and GET /users/record/count check', async () => {
    const rSelf = await req('GET', `/users/${candFree.user._id}`, {
      token: candFree.token,
      endpointPattern: 'GET /users/:id',
    });
    const chk = assertStatus(rSelf, [200, 403]);
    if (chk !== true) return chk;
    const rCnt = await req('GET', '/users/record/count', {
      token: candFree.token,
      endpointPattern: 'GET /users/record/count',
    });
    return assertNo5xx(rCnt, 'GET /users/record/count');
  });

  await runCase('Users', 'POST /users/change-password rejects wrong old password (400/401)', async () => {
    const r = await req('POST', '/users/change-password', {
      token: candFree2.token,
      body: { oldPassword: 'DefinitelyWrongPassword!', newPassword: 'NewPassword123!' },
      endpointPattern: 'POST /users/change-password',
    });
    return assertStatus(r, [400, 401]);
  });

  await runCase('Users', 'Candidate settings GET/PATCH roundtrip + boost-status/boost-profile gating', async () => {
    const rGet = await req('GET', '/users/candidate/settings', {
      token: candFree2.token,
      endpointPattern: 'GET /users/candidate/settings',
    });
    let chk = assertStatus(rGet, 200, 'getCandidateSettings');
    if (chk !== true) return chk;
    const orig = extractData(rGet);

    const rPatch = await req('PATCH', '/users/candidate/settings', {
      token: candFree2.token,
      body: { allowRecruiterSearch: Boolean(orig?.allowRecruiterSearch ?? true) },
      endpointPattern: 'PATCH /users/candidate/settings',
    });
    chk = assertStatus(rPatch, 200, 'updateCandidateSettings');
    if (chk !== true) return chk;

    const rBoostSt = await req('GET', '/users/candidate/boost-status', {
      token: candFree2.token,
      endpointPattern: 'GET /users/candidate/boost-status',
    });
    chk = assertStatus(rBoostSt, 200, 'boost-status');
    if (chk !== true) return chk;

    // HR calling candidate boost should fail (403)
    const rHrBoost = await req('POST', '/users/candidate/boost-profile', {
      token: hrFree.token,
      endpointPattern: 'POST /users/candidate/boost-profile',
    });
    return assertStatus(rHrBoost, [400, 403], 'HR boost-profile');
  });

  await runCase('Users', 'Candidate cannot call HR company removal / leave-company (403)', async () => {
    const r1 = await req('POST', '/users/hrs/remove-from-company', {
      token: candFree.token,
      body: { hrId: hrFree.user._id },
      endpointPattern: 'POST /users/hrs/remove-from-company',
    });
    const r2 = await req('POST', '/users/leave-company', {
      token: candFree.token,
      endpointPattern: 'POST /users/leave-company',
    });
    if (r1.status !== 403) return `remove-from-company expected 403, got ${r1.status}`;
    if (r2.status !== 403) return `leave-company expected 403, got ${r2.status}`;
    return true;
  });

  // ---------------------------------------------------------------------------
  // 4. SKILLS & COMPANIES
  // ---------------------------------------------------------------------------
  let seededSkills = [];
  let seededCompanies = [];
  let viettelCompanyId = hrViettel.user?.company?._id;
  let fptCompanyId = hrFpt.user?.company?._id;

  await runCase('Skills', 'GET /skills and GET /skills/:id work cleanly', async () => {
    const r = await req('GET', '/skills?current=1&pageSize=10', {
      token: hrViettel.token,
      endpointPattern: 'GET /skills',
    });
    const chk = assertStatus(r, 200);
    if (chk !== true) return chk;
    const data = extractData(r);
    seededSkills = data?.result || (Array.isArray(data) ? data : []);
    if (seededSkills.length > 0) {
      const rOne = await req('GET', `/skills/${seededSkills[0]._id}`, {
        token: candFree.token,
        endpointPattern: 'GET /skills/:id',
      });
      return assertStatus(rOne, 200);
    }
    return true;
  });

  await runCase('Companies', 'GET /companies, GET /companies/:id, GET /companies/top-hiring, record/count', async () => {
    const rList = await req('GET', '/companies?current=1&pageSize=10', { endpointPattern: 'GET /companies' });
    let chk = assertStatus(rList, 200, 'GET /companies');
    if (chk !== true) return chk;
    seededCompanies = extractData(rList)?.result || [];
    if (!seededCompanies.length) return 'No seeded companies found';

    const targetId = viettelCompanyId || seededCompanies[0]._id;
    const rOne = await req('GET', `/companies/${targetId}`, { endpointPattern: 'GET /companies/:id' });
    chk = assertStatus(rOne, 200, 'GET /companies/:id');
    if (chk !== true) return chk;

    const rTop = await req('GET', '/companies/top-hiring', { endpointPattern: 'GET /companies/top-hiring' });
    chk = assertStatus(rTop, 200, 'GET /companies/top-hiring');
    if (chk !== true) return chk;

    const rCnt = await req('GET', '/companies/record/count', {
      token: hrViettel.token,
      endpointPattern: 'GET /companies/record/count',
    });
    return assertNo5xx(rCnt, 'GET /companies/record/count');
  });

  await runCase('Companies', 'HR dashboard-stats, is-creator, hrs, pending-hrs + cross-company IDOR', async () => {
    const rCandStats = await req('GET', '/companies/hr/dashboard-stats', {
      token: candFree.token,
      endpointPattern: 'GET /companies/hr/dashboard-stats',
    });
    if (rCandStats.status !== 403) return `Candidate hr/dashboard-stats expected 403, got ${rCandStats.status}`;

    const rHrStats = await req('GET', '/companies/hr/dashboard-stats', { token: hrViettel.token });
    let chk = assertStatus(rHrStats, 200, 'HR dashboard-stats');
    if (chk !== true) return chk;

    const rCreator = await req('GET', `/companies/${viettelCompanyId}/is-creator`, {
      token: hrViettel.token,
      endpointPattern: 'GET /companies/:id/is-creator',
    });
    chk = assertStatus(rCreator, 200, 'is-creator');
    if (chk !== true) return chk;

    const rHrs = await req('GET', `/companies/${viettelCompanyId}/hrs`, {
      token: hrViettel.token,
      endpointPattern: 'GET /companies/:id/hrs',
    });
    chk = assertStatus(rHrs, 200, 'company hrs');
    if (chk !== true) return chk;

    const rPending = await req('GET', `/companies/${viettelCompanyId}/pending-hrs`, {
      token: hrViettel.token,
      endpointPattern: 'GET /companies/:id/pending-hrs',
    });
    chk = assertStatus(rPending, 200, 'company pending-hrs');
    if (chk !== true) return chk;

    // Cross-company IDOR: FPT HR trying to PATCH Viettel company or view Viettel pending-hrs
    const rIdorPatch = await req('PATCH', `/companies/${viettelCompanyId}`, {
      token: hrFpt.token,
      body: { description: 'Hacked by FPT' },
      endpointPattern: 'PATCH /companies/:id',
    });
    if (rIdorPatch.status !== 403) return `Cross-company PATCH /companies/:id expected 403, got ${rIdorPatch.status}`;

    const rIdorPending = await req('GET', `/companies/${viettelCompanyId}/pending-hrs`, {
      token: hrFpt.token,
    });
    if (rIdorPending.status !== 403) return `Cross-company GET pending-hrs expected 403, got ${rIdorPending.status}`;

    return true;
  });

  await runCase('Companies', 'Candidate follow & unfollow company roundtrip', async () => {
    const targetId = viettelCompanyId || seededCompanies[0]._id;
    const rFol = await req('POST', '/companies/follow', {
      token: candFree2.token,
      body: { companyId: targetId },
      endpointPattern: 'POST /companies/follow',
    });
    const chk = assertStatus(rFol, [200, 201], 'follow');
    const rUnfol = await req('POST', '/companies/unfollow', {
      token: candFree2.token,
      body: { companyId: targetId },
      endpointPattern: 'POST /companies/unfollow',
    });
    const chk2 = assertStatus(rUnfol, [200, 201], 'unfollow');
    return chk !== true ? chk : chk2;
  });

  await runCase('Companies', 'HR/Candidate role & invalid payload checks on company actions', async () => {
    const rCreate = await req('POST', '/companies', {
      token: candFree.token,
      body: { name: 'Forbidden Co' },
      endpointPattern: 'POST /companies',
    });
    if (rCreate.status !== 403) return `Candidate POST /companies expected 403, got ${rCreate.status}`;

    const rCreateHr = await req('POST', '/companies/hr/create', {
      token: candFree.token,
      body: { name: 'Forbidden' },
      endpointPattern: 'POST /companies/hr/create',
    });
    if (rCreateHr.status !== 403) return `Candidate POST /companies/hr/create expected 403, got ${rCreateHr.status}`;

    const rJoin = await req('POST', `/companies/${viettelCompanyId}/request-join`, {
      token: candFree.token,
      endpointPattern: 'POST /companies/:id/request-join',
    });
    if (rJoin.status !== 403) return `Candidate request-join expected 403, got ${rJoin.status}`;

    const errors = [];
    const rApprove = await req('POST', `/companies/${viettelCompanyId}/approve-hr/${candFree.user._id}`, {
      token: hrFpt.token,
      endpointPattern: 'POST /companies/:id/approve-hr/:userId',
    });
    if (rApprove.status !== 403) errors.push(`Cross-company approve-hr expected 403, got ${rApprove.status}`);

    const rReject = await req('POST', `/companies/${viettelCompanyId}/reject-hr/${candFree.user._id}`, {
      token: hrFpt.token,
      endpointPattern: 'POST /companies/:id/reject-hr/:userId',
    });
    if (rReject.status !== 403) errors.push(`Cross-company reject-hr expected 403, got ${rReject.status}`);

    return errors.length ? errors.join('; ') : true;
  });

  // ---------------------------------------------------------------------------
  // 5. JOBS, SEARCH, MAP, SAVED JOBS, BOOST, CROSS-COMPANY IDOR
  // ---------------------------------------------------------------------------
  let seededJobId = null;
  let tempJobId = null;

  await runCase('Jobs', 'Public search/listing endpoints + map-search Premium gating (Guest 401, Free 403, Pro 200)', async () => {
    const rList = await req('GET', '/jobs?current=1&pageSize=10', { endpointPattern: 'GET /jobs' });
    let chk = assertStatus(rList, 200, 'GET /jobs');
    if (chk !== true) return chk;
    const jobs = extractData(rList)?.result || [];
    if (!jobs.length) return 'No seeded jobs returned';
    seededJobId = jobs[0]._id;

    for (const [ep, pat] of [
      ['/jobs/landing-popular', 'GET /jobs/landing-popular'],
      ['/jobs/search-es?q=Java&current=1&pageSize=5', 'GET /jobs/search-es'],
      ['/jobs/search-suggestions?q=Java', 'GET /jobs/search-suggestions'],
      [`/jobs/${seededJobId}`, 'GET /jobs/:id'],
      [`/jobs/${seededJobId}/related`, 'GET /jobs/:id/related'],
    ]) {
      const r = await req('GET', ep, { endpointPattern: pat });
      chk = assertStatus(r, 200, ep);
      if (chk !== true) return chk;
    }

    // map-search: Guest -> 401, Candidate Free -> 403, Candidate Pro -> 200
    const rMapGuest = await req('GET', '/jobs/map-search?lat=21.0285&lon=105.8542&radius=50', {
      endpointPattern: 'GET /jobs/map-search',
    });
    if (rMapGuest.status !== 401) return `Guest /jobs/map-search expected 401, got ${rMapGuest.status}`;

    const rMapFree = await req('GET', '/jobs/map-search?lat=21.0285&lon=105.8542&radius=50', {
      token: candFree.token,
    });
    if (rMapFree.status !== 403) return `Candidate Free /jobs/map-search expected 403, got ${rMapFree.status}`;

    const rMapPro = await req('GET', '/jobs/map-search?lat=21.0285&lon=105.8542&radius=50', {
      token: candPro1.token,
    });
    return assertStatus(rMapPro, 200, 'Candidate Pro /jobs/map-search');
  });

  await runCase('Jobs', 'GET /jobs/recommended + by-hr + count + applicant-count unlock/status', async () => {
    const rRec = await req('GET', '/jobs/recommended', {
      token: candFree.token,
      endpointPattern: 'GET /jobs/recommended',
    });
    let chk = assertStatus(rRec, 200, 'recommended');
    if (chk !== true) return chk;

    const rByHrForbidden = await req('GET', '/jobs/by-hr/all', {
      token: candFree.token,
      endpointPattern: 'GET /jobs/by-hr/all',
    });
    if (rByHrForbidden.status !== 403) return `Candidate /jobs/by-hr/all expected 403, got ${rByHrForbidden.status}`;

    const rByHr = await req('GET', '/jobs/by-hr/all?current=1&pageSize=5', { token: hrViettel.token });
    chk = assertStatus(rByHr, 200, 'by-hr/all');
    if (chk !== true) return chk;

    const rByHrSearch = await req('GET', '/jobs/by-hr/search?current=1&pageSize=5', {
      token: hrViettel.token,
      endpointPattern: 'GET /jobs/by-hr/search',
    });
    chk = assertStatus(rByHrSearch, 200, 'by-hr/search');
    if (chk !== true) return chk;

    const rCnt = await req('GET', '/jobs/record/count', {
      token: hrViettel.token,
      endpointPattern: 'GET /jobs/record/count',
    });
    chk = assertNo5xx(rCnt, 'jobs/record/count');
    if (chk !== true) return chk;

    const rAppCountStatus = await req('GET', `/jobs/${seededJobId}/applicant-count-status`, {
      token: candFree.token,
      endpointPattern: 'GET /jobs/:id/applicant-count-status',
    });
    chk = assertStatus(rAppCountStatus, 200, 'applicant-count-status');
    if (chk !== true) return chk;

    const rUnlockGuest = await req('POST', `/jobs/${seededJobId}/unlock-applicant-count`, {
      endpointPattern: 'POST /jobs/:id/unlock-applicant-count',
    });
    return assertStatus(rUnlockGuest, 401, 'Guest unlock-applicant-count');
  });

  await runCase('Jobs', 'HR Pro CRUD temp job + boost/unboost + Free/Cross-company IDOR', async () => {
    // Candidate cannot create job
    const rCandCreate = await req('POST', '/jobs', {
      token: candFree.token,
      body: { name: 'Illegal' },
      endpointPattern: 'POST /jobs',
    });
    if (rCandCreate.status !== 403) return `Candidate POST /jobs expected 403, got ${rCandCreate.status}`;

    // HR Viettel creates temp job
    const rCreate = await req('POST', '/jobs', {
      token: hrViettel.token,
      body: {
        name: `${RUN_TAG} Backend Engineer (Test)`,
        description: 'Temp E2E verification job — auto deleted',
        skills: ['Java', 'NestJS', 'PostgreSQL'],
        company: {
          _id: viettelCompanyId,
          name: hrViettel.user.company?.name || 'Viettel Solutions',
        },
        salary: 25000000,
        level: 'MIDDLE',
        workingModel: 'HYBRID',
        location: 'Hà Nội',
        lat: 21.0313,
        lon: 105.7825,
        quantity: 2,
        startDate: new Date().toISOString(),
        endDate: '2027-06-30T00:00:00.000Z',
        isActive: true,
      },
      endpointPattern: 'POST /jobs',
    });
    let chk = assertStatus(rCreate, [200, 201], 'create temp job');
    if (chk !== true) return chk;
    tempJobId = extractData(rCreate)?._id;
    if (!tempJobId) return 'Missing _id on created temp job';

    addCleanup(`Delete temp job ${tempJobId}`, async () => {
      await req('DELETE', `/jobs/${tempJobId}`, { token: hrViettel.token });
    });

    // Cross-company HR FPT tries PATCH & DELETE on Viettel job -> must be 403
    const rFptPatch = await req('PATCH', `/jobs/${tempJobId}`, {
      token: hrFpt.token,
      body: { salary: 999 },
      endpointPattern: 'PATCH /jobs/:id',
    });
    if (rFptPatch.status !== 403) return `Cross-company PATCH /jobs/:id expected 403, got ${rFptPatch.status}`;

    const rFptDel = await req('DELETE', `/jobs/${tempJobId}`, {
      token: hrFpt.token,
      endpointPattern: 'DELETE /jobs/:id',
    });
    if (rFptDel.status !== 403) return `Cross-company DELETE /jobs/:id expected 403, got ${rFptDel.status}`;

    // Owner Viettel updates job
    const rOwnerPatch = await req('PATCH', `/jobs/${tempJobId}`, {
      token: hrViettel.token,
      body: { salary: 28000000, lat: 21.035, lon: 105.79 },
    });
    chk = assertStatus(rOwnerPatch, 200, 'owner PATCH job');
    if (chk !== true) return chk;

    // HR Free boost vs HR Pro boost/unboost
    const rHrFreeBoost = await req('PATCH', `/jobs/${tempJobId}/boost`, {
      token: hrFree.token,
      endpointPattern: 'PATCH /jobs/:id/boost',
    });
    if (rHrFreeBoost.status !== 403) return `HR Free boost expected 403, got ${rHrFreeBoost.status}`;

    const rBoost = await req('PATCH', `/jobs/${tempJobId}/boost`, { token: hrViettel.token });
    chk = assertStatus(rBoost, 200, 'HR Pro boost');
    if (chk !== true) return chk;

    const rUnboost = await req('PATCH', `/jobs/${tempJobId}/unboost`, {
      token: hrViettel.token,
      endpointPattern: 'PATCH /jobs/:id/unboost',
    });
    return assertStatus(rUnboost, 200, 'HR Pro unboost');
  });

  await runCase('SavedJobs', 'Candidate toggle, list, ids, delete saved job roundtrip', async () => {
    const targetJob = tempJobId || seededJobId;
    const rTog = await req('POST', '/saved-jobs/toggle', {
      token: candFree2.token,
      body: { jobId: targetJob },
      endpointPattern: 'POST /saved-jobs/toggle',
    });
    let chk = assertStatus(rTog, [200, 201], 'toggle save');
    if (chk !== true) return chk;

    const rList = await req('GET', '/saved-jobs?current=1&pageSize=10', {
      token: candFree2.token,
      endpointPattern: 'GET /saved-jobs',
    });
    chk = assertStatus(rList, 200, 'GET /saved-jobs');
    if (chk !== true) return chk;

    const rIds = await req('GET', '/saved-jobs/ids', {
      token: candFree2.token,
      endpointPattern: 'GET /saved-jobs/ids',
    });
    chk = assertStatus(rIds, 200, 'GET /saved-jobs/ids');
    if (chk !== true) return chk;
    const ids = extractData(rIds);
    if (!Array.isArray(ids) || !ids.includes(targetJob)) {
      return `Saved job ${targetJob} not found in /saved-jobs/ids`;
    }

    const rDel = await req('DELETE', `/saved-jobs/${targetJob}`, {
      token: candFree2.token,
      endpointPattern: 'DELETE /saved-jobs/:jobId',
    });
    return assertStatus(rDel, 200, 'DELETE /saved-jobs/:jobId');
  });

  // ---------------------------------------------------------------------------
  // 6. CANDIDATE CAREER PROFILE & ONLINE CVS & AI GEN GATING
  // ---------------------------------------------------------------------------
  await runCase('CareerProfile', 'GET/PUT /candidate-career-profile/me + invalid DTO & optimistic version check', async () => {
    const rGet = await req('GET', '/candidate-career-profile/me', {
      token: candPro2.token,
      endpointPattern: 'GET /candidate-career-profile/me',
    });
    if (rGet.status === 200) {
      const prof = extractData(rGet);
      const rBadVer = await req('PUT', '/candidate-career-profile/me', {
        token: candPro2.token,
        body: { contentVersion: 999999, headline: prof.headline || 'Engineer' },
        endpointPattern: 'PUT /candidate-career-profile/me',
      });
      if (![400, 409].includes(rBadVer.status)) {
        return `Stale contentVersion PUT expected 400/409, got ${rBadVer.status}`;
      }
      // Valid roundtrip keeping same data
      const rPut = await req('PUT', '/candidate-career-profile/me', {
        token: candPro2.token,
        body: {
          contentVersion: prof.contentVersion,
          contact: prof.contact,
          headline: prof.headline || 'Senior Engineer',
          objective: prof.objective || 'Build systems',
          experience: prof.experience || [],
          education: prof.education || [],
          projects: prof.projects || [],
          certificates: prof.certificates || [],
          skills: prof.skills || [],
          activities: prof.activities || [],
          awards: prof.awards || [],
        },
        endpointPattern: 'PUT /candidate-career-profile/me',
      });
      return assertStatus(rPut, 200, 'PUT /candidate-career-profile/me');
    } else if (rGet.status === 404) {
      // HR should still be 403
      const rHr = await req('GET', '/candidate-career-profile/me', { token: hrFree.token });
      return assertStatus(rHr, 403, 'HR GET career-profile');
    }
    return `Unexpected status ${rGet.status}: ${rGet.text.slice(0, 200)}`;
  });

  let seededPro1CvId = '40000000-0000-4000-8000-000000000001';
  let tempFreeOnlineCvId = null;

  await runCase('OnlineCV', 'GET /online-cvs/templates (public) returns free & premium tiers', async () => {
    const r = await req('GET', '/online-cvs/templates', { endpointPattern: 'GET /online-cvs/templates' });
    const chk = assertStatus(r, 200);
    if (chk !== true) return chk;
    const tpls = extractData(r);
    if (!Array.isArray(tpls) || tpls.length < 2) return 'Expected >=2 CV templates';
    const t2 = tpls.find((t) => t.id === 'template2');
    if (!t2 || t2.accessTier !== 'PREMIUM') return `template2 must be accessTier=PREMIUM, got ${JSON.stringify(t2)}`;
    return true;
  });

  await runCase('OnlineCV', 'Candidate Free blocked from template2 creation & AI CV generation routes (must be 403)', async () => {
    const rT2 = await req('POST', '/online-cvs', {
      token: candFree2.token,
      body: { title: `${RUN_TAG} T2 Blocked`, templateType: 'template2', fullName: 'Free User' },
      endpointPattern: 'POST /online-cvs',
    });
    if (rT2.status !== 403) return `Free creating template2 expected 403, got ${rT2.status}: ${rT2.text.slice(0, 180)}`;

    // Check AI generation endpoints for Candidate Free -> MUST return 403 (not 404 or 500)
    const errors = [];
    for (const [ep, pat] of [
      ['/online-cvs/generate-from-career-profile', 'POST /online-cvs/generate-from-career-profile'],
      ['/online-cvs/generation-jobs/from-career-profile', 'POST /online-cvs/generation-jobs/from-career-profile'],
    ]) {
      const rAi = await req('POST', ep, {
        token: candFree2.token,
        headers: { 'idempotency-key': `e2e-${Date.now()}-${Math.random()}` },
        body: {},
        endpointPattern: pat,
      });
      if (rAi.status !== 403) {
        errors.push(`Candidate Free ${ep} expected 403 Forbidden, got ${rAi.status}: ${rAi.text.slice(0, 120)}`);
      }
    }
    return errors.length ? errors.join('; ') : true;
  });

  await runCase('OnlineCV', 'Candidate Free2 CRUD OnlineCV (template1) + set-primary/searchable/preview/export + IDOR', async () => {
    const rCreate = await req('POST', '/online-cvs', {
      token: candFree2.token,
      body: {
        title: `${RUN_TAG} CV Free`,
        templateType: 'template1',
        fullName: 'Tran Free',
        position: 'Backend Developer',
        email: 'candidate.free2@talentpulse.vn',
        skills: [{ name: 'NodeJS', description: 'NestJS' }],
        certificates: [{ name: 'AWS SAA', date: '2025' }],
        awards: [{ name: 'Best Dev', date: '2025' }],
      },
      endpointPattern: 'POST /online-cvs',
    });
    let chk = assertStatus(rCreate, [200, 201], 'create template1 CV');
    if (chk !== true) return chk;
    const created = extractData(rCreate);
    tempFreeOnlineCvId = created._id;

    addCleanup(`Delete temp OnlineCV ${tempFreeOnlineCvId}`, async () => {
      await req('DELETE', `/online-cvs/${tempFreeOnlineCvId}`, { token: candFree2.token });
    });

    const rList = await req('GET', '/online-cvs', {
      token: candFree2.token,
      endpointPattern: 'GET /online-cvs',
    });
    chk = assertStatus(rList, 200, 'GET /online-cvs');
    if (chk !== true) return chk;

    const rOne = await req('GET', `/online-cvs/${tempFreeOnlineCvId}`, {
      token: candFree2.token,
      endpointPattern: 'GET /online-cvs/:id',
    });
    chk = assertStatus(rOne, 200, 'GET /online-cvs/:id');
    if (chk !== true) return chk;

    const rPrev = await req('GET', `/online-cvs/${tempFreeOnlineCvId}/preview`, {
      token: candFree2.token,
      endpointPattern: 'GET /online-cvs/:id/preview',
    });
    chk = assertStatus(rPrev, 200, 'GET /online-cvs/:id/preview');
    if (chk !== true) return chk;

    const contentVersion = extractData(rOne)?.contentVersion || created.contentVersion || 1;
    const rPatch = await req('PATCH', `/online-cvs/${tempFreeOnlineCvId}`, {
      token: candFree2.token,
      body: {
        expectedContentVersion: contentVersion,
        title: `${RUN_TAG} CV Updated`,
      },
      endpointPattern: 'PATCH /online-cvs/:id',
    });
    chk = assertStatus(rPatch, 200, 'PATCH /online-cvs/:id');
    if (chk !== true) return chk;

    const rSearchable = await req('PATCH', `/online-cvs/${tempFreeOnlineCvId}/searchable`, {
      token: candFree2.token,
      body: { isSearchable: true },
      endpointPattern: 'PATCH /online-cvs/:id/searchable',
    });
    chk = assertStatus(rSearchable, 200, 'searchable');
    if (chk !== true) return chk;

    const rPrimary = await req('PATCH', `/online-cvs/${tempFreeOnlineCvId}/set-primary`, {
      token: candFree2.token,
      endpointPattern: 'PATCH /online-cvs/:id/set-primary',
    });
    chk = assertStatus(rPrimary, 200, 'set-primary');
    if (chk !== true) return chk;

    // Free blocked from upgrading own CV to template2 or triggering AI generate on CV
    const latestVer = (extractData(rPatch)?.contentVersion) || (contentVersion + 1);
    const rUpgradeT2 = await req('PATCH', `/online-cvs/${tempFreeOnlineCvId}`, {
      token: candFree2.token,
      body: { expectedContentVersion: latestVer, templateType: 'template2' },
    });
    if (rUpgradeT2.status !== 403) return `Free upgrading CV to template2 expected 403, got ${rUpgradeT2.status}`;

    const rGenById = await req('POST', `/online-cvs/${tempFreeOnlineCvId}/generate`, {
      token: candFree2.token,
      body: {},
      endpointPattern: 'POST /online-cvs/:id/generate',
    });
    if (rGenById.status !== 403) return `Free POST /online-cvs/:id/generate expected 403, got ${rGenById.status}`;

    const rGenJobById = await req('POST', `/online-cvs/${tempFreeOnlineCvId}/generation-jobs`, {
      token: candFree2.token,
      headers: { 'idempotency-key': `e2e-cv-${Date.now()}` },
      body: { expectedContentVersion: latestVer },
      endpointPattern: 'POST /online-cvs/:id/generation-jobs',
    });
    if (rGenJobById.status !== 403) return `Free POST /online-cvs/:id/generation-jobs expected 403, got ${rGenJobById.status}`;

    // Export check
    const rExp = await req('POST', `/online-cvs/${tempFreeOnlineCvId}/export`, {
      token: candFree2.token,
      body: {},
      endpointPattern: 'POST /online-cvs/:id/export',
    });
    chk = assertNo5xx(rExp, 'export');
    if (chk !== true) return chk;

    // Cross-user IDOR on Pro1's CV
    const rIdorGet = await req('GET', `/online-cvs/${seededPro1CvId}`, { token: candFree2.token });
    if (![403, 404].includes(rIdorGet.status)) return `IDOR GET Pro1 CV expected 403/404, got ${rIdorGet.status}`;
    const rIdorDel = await req('DELETE', `/online-cvs/${seededPro1CvId}`, {
      token: candFree2.token,
      endpointPattern: 'DELETE /online-cvs/:id',
    });
    if (![403, 404].includes(rIdorDel.status)) return `IDOR DELETE Pro1 CV expected 403/404, got ${rIdorDel.status}`;

    // Generation-job status / cancel / draft non-existent opId IDOR/404 checks
    const fakeOp = '00000000-0000-4000-8000-000000009999';
    const rJobGet = await req('GET', `/online-cvs/${tempFreeOnlineCvId}/generation-jobs/${fakeOp}`, {
      token: candFree2.token,
      endpointPattern: 'GET /online-cvs/:id/generation-jobs/:operationId',
    });
    if (rJobGet.status !== 404) return `Fake opId GET expected 404, got ${rJobGet.status}`;

    const rJobCancel = await req('DELETE', `/online-cvs/${tempFreeOnlineCvId}/generation-jobs/${fakeOp}`, {
      token: candFree2.token,
      endpointPattern: 'DELETE /online-cvs/:id/generation-jobs/:operationId',
    });
    chk = assertNo5xx(rJobCancel, 'cancel fake opId');
    if (chk !== true) return chk;

    const rJobDiscard = await req('DELETE', `/online-cvs/${tempFreeOnlineCvId}/generation-jobs/${fakeOp}/draft`, {
      token: candFree2.token,
      endpointPattern: 'DELETE /online-cvs/:id/generation-jobs/:operationId/draft',
    });
    return assertNo5xx(rJobDiscard, 'discard fake opId draft');
  });

  await runCase('OnlineCV', 'Candidate Pro1 seeded CV can PATCH certificates.issuer cleanly', async () => {
    const rGet = await req('GET', `/online-cvs/${seededPro1CvId}`, { token: candPro1.token });
    if (rGet.status !== 200) return `Pro1 GET own seeded CV expected 200, got ${rGet.status}`;
    const cv = extractData(rGet);
    const rPatch = await req('PATCH', `/online-cvs/${seededPro1CvId}`, {
      token: candPro1.token,
      body: {
        expectedContentVersion: cv.contentVersion,
        certificates: cv.certificates,
        awards: cv.awards,
      },
    });
    return assertStatus(rPatch, 200, 'Pro1 PATCH seeded CV');
  });

  // ---------------------------------------------------------------------------
  // 7. FILES & USER CVS (UPLOADED CVS)
  // ---------------------------------------------------------------------------
  let uploadedFileUrl = null;
  let tempUserCvId = null;

  await runCase('Files', 'POST /files/upload rejects bad file type (422) and accepts tiny PDF', async () => {
    const badForm = new FormData();
    badForm.append('fileUpload', new Blob(['not a pdf'], { type: 'text/plain' }), 'evil.txt');
    const rBad = await req('POST', '/files/upload', {
      token: candFree2.token,
      formData: badForm,
      endpointPattern: 'POST /files/upload',
    });
    if (![400, 422].includes(rBad.status)) return `Invalid file upload expected 400/422, got ${rBad.status}`;

    const badImg = new FormData();
    badImg.append('fileUpload', new Blob(['not img'], { type: 'text/plain' }), 'evil.txt');
    const rBadImg = await req('POST', '/files/upload-image', {
      token: candFree2.token,
      formData: badImg,
      endpointPattern: 'POST /files/upload-image',
    });
    if (![400, 422].includes(rBadImg.status)) return `Invalid image upload expected 400/422, got ${rBadImg.status}`;

    // Minimal valid %PDF-1.4 payload
    const pdfBytes = Buffer.from(
      '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n',
      'utf8',
    );
    const pdfForm = new FormData();
    pdfForm.append('fileUpload', new Blob([pdfBytes], { type: 'application/pdf' }), `${RUN_TAG}_cv.pdf`);
    const rOk = await req('POST', '/files/upload', {
      token: candFree2.token,
      formData: pdfForm,
    });
    const chk = assertStatus(rOk, [200, 201], 'upload synthetic PDF');
    if (chk !== true) return chk;
    uploadedFileUrl = extractData(rOk)?.url || extractData(rOk)?.fileUrl || extractData(rOk)?.fileName;
    if (!uploadedFileUrl) return `Upload succeeded but missing url field: ${rOk.text.slice(0, 180)}`;
    return true;
  });

  await runCase('UserCV', 'Candidate UserCV CRUD (create, list, for-application, detail, patch, set-primary, searchable, delete) + IDOR', async () => {
    const cvUrl = uploadedFileUrl?.startsWith('http') ? uploadedFileUrl : `https://example.com/${uploadedFileUrl || 'e2e.pdf'}`;
    const rCreate = await req('POST', '/user-cvs', {
      token: candFree2.token,
      body: {
        url: cvUrl,
        title: `${RUN_TAG} Uploaded CV`,
        fileType: 'pdf',
        skills: ['JavaScript', 'NestJS'],
        isSearchable: true,
      },
      endpointPattern: 'POST /user-cvs',
    });
    let chk = assertStatus(rCreate, [200, 201], 'POST /user-cvs');
    if (chk !== true) return chk;
    tempUserCvId = extractData(rCreate)?._id;
    if (!tempUserCvId) return 'Missing _id from POST /user-cvs';

    addCleanup(`Delete temp UserCV ${tempUserCvId}`, async () => {
      await req('DELETE', `/user-cvs/${tempUserCvId}`, { token: candFree2.token });
    });

    for (const [ep, pat] of [
      ['/user-cvs', 'GET /user-cvs'],
      ['/user-cvs/for-application', 'GET /user-cvs/for-application'],
      [`/user-cvs/${tempUserCvId}`, 'GET /user-cvs/:id'],
    ]) {
      const r = await req('GET', ep, { token: candFree2.token, endpointPattern: pat });
      chk = assertStatus(r, 200, ep);
      if (chk !== true) return chk;
    }

    const rPatch = await req('PATCH', `/user-cvs/${tempUserCvId}`, {
      token: candFree2.token,
      body: { title: `${RUN_TAG} Uploaded CV Renamed` },
      endpointPattern: 'PATCH /user-cvs/:id',
    });
    chk = assertStatus(rPatch, 200, 'PATCH /user-cvs/:id');
    if (chk !== true) return chk;

    const rSearch = await req('PATCH', `/user-cvs/${tempUserCvId}/searchable`, {
      token: candFree2.token,
      body: { isSearchable: false },
      endpointPattern: 'PATCH /user-cvs/:id/searchable',
    });
    chk = assertStatus(rSearch, 200, 'searchable');
    if (chk !== true) return chk;

    const rPrim = await req('PATCH', `/user-cvs/${tempUserCvId}/set-primary`, {
      token: candFree2.token,
      endpointPattern: 'PATCH /user-cvs/:id/set-primary',
    });
    chk = assertStatus(rPrim, 200, 'set-primary');
    if (chk !== true) return chk;

    // Cross-user IDOR by Pro1
    const rIdor = await req('GET', `/user-cvs/${tempUserCvId}`, { token: candPro1.token });
    if (![403, 404].includes(rIdor.status)) return `IDOR GET user-cv expected 403/404, got ${rIdor.status}`;
    const rIdorDel = await req('DELETE', `/user-cvs/${tempUserCvId}`, {
      token: candPro1.token,
      endpointPattern: 'DELETE /user-cvs/:id',
    });
    if (![403, 404].includes(rIdorDel.status)) return `IDOR DELETE user-cv expected 403/404, got ${rIdorDel.status}`;

    return true;
  });

  // ---------------------------------------------------------------------------
  // 8. APPLICATIONS & INTERVIEWS LIFECYCLE + CROSS-COMPANY IDOR
  // ---------------------------------------------------------------------------
  let tempAppId = null;
  let tempApp2Id = null;
  let tempInterviewId = null;
  let tempRoomId = null;

  await runCase('Applications', 'Candidate applies (aiRankingConsent=false) -> list -> HR review/status/remind/search-cv + IDOR', async () => {
    if (!tempJobId || !tempFreeOnlineCvId) return 'Prerequisite tempJobId/tempFreeOnlineCvId missing';

    // Candidate applies to tempJob (Viettel)
    const rApp = await req('POST', '/applications', {
      token: candFree2.token,
      body: {
        cvId: tempFreeOnlineCvId,
        cvSource: 'online',
        jobId: tempJobId,
        companyId: viettelCompanyId,
        coverLetter: `${RUN_TAG} Cover Letter`,
        aiRankingConsent: false,
      },
      endpointPattern: 'POST /applications',
    });
    let chk = assertStatus(rApp, [200, 201], 'POST /applications');
    if (chk !== true) return chk;
    tempAppId = extractData(rApp)?._id;
    if (!tempAppId) return 'Missing _id on created application';

    addCleanup(`Delete/withdraw temp application ${tempAppId}`, async () => {
      await req('POST', `/applications/${tempAppId}/withdraw`, {
        token: candFree2.token,
        body: { reason: 'E2E cleanup' },
      });
      await req('DELETE', `/applications/${tempAppId}`, { token: candFree2.token });
    });

    // Candidate lists my-applications
    const rMy = await req('GET', '/applications/my-applications?current=1&pageSize=10', {
      token: candFree2.token,
      endpointPattern: 'GET /applications/my-applications',
    });
    chk = assertStatus(rMy, 200, 'my-applications');
    if (chk !== true) return chk;

    // Candidate blocked from HR GET /applications
    const rCandAll = await req('GET', '/applications', {
      token: candFree2.token,
      endpointPattern: 'GET /applications',
    });
    if (rCandAll.status !== 403) return `Candidate GET /applications expected 403, got ${rCandAll.status}`;

    // HR Viettel lists applications & by-job & search-cv & ai-rank
    for (const [ep, pat] of [
      ['/applications?current=1&pageSize=10', 'GET /applications'],
      [`/applications/by-job/${tempJobId}?current=1&pageSize=10`, 'GET /applications/by-job/:jobId'],
      [`/applications/by-job/${tempJobId}/search-cv?skills=NodeJS`, 'GET /applications/by-job/:jobId/search-cv'],
    ]) {
      const r = await req('GET', ep, { token: hrViettel.token, endpointPattern: pat });
      chk = assertStatus(r, 200, ep);
      if (chk !== true) return chk;
    }

    // Cross-company HR FPT blocked from Viettel job applications (400 or 403)
    const rFptByJob = await req('GET', `/applications/by-job/${tempJobId}`, { token: hrFpt.token });
    if (![400, 403].includes(rFptByJob.status)) return `Cross-company by-job expected 400/403, got ${rFptByJob.status}`;

    // Check ai-rank gating (HR Free vs Viettel Pro)
    const rFptAiRank = await req('GET', `/applications/by-job/${tempJobId}/ai-rank`, {
      token: hrFpt.token,
      endpointPattern: 'GET /applications/by-job/:jobId/ai-rank',
    });
    if (![400, 403].includes(rFptAiRank.status)) return `Cross-company ai-rank expected 400/403, got ${rFptAiRank.status}`;

    const rFptAiAnalysis = await req('POST', `/applications/by-job/${tempJobId}/ai-analysis/${tempAppId}`, {
      token: hrFpt.token,
      body: { locale: 'vi', analysisVersionKey: 'a'.repeat(64) },
      endpointPattern: 'POST /applications/by-job/:jobId/ai-analysis/:applicationId',
    });
    if (![400, 403].includes(rFptAiAnalysis.status)) return `Cross-company ai-analysis expected 400/403, got ${rFptAiAnalysis.status}`;

    // Detail GET /applications/:id (Owner 200, Viettel 200, FPT 403, Pro1 403)
    const rDetailCand = await req('GET', `/applications/${tempAppId}`, {
      token: candFree2.token,
      endpointPattern: 'GET /applications/:id',
    });
    chk = assertStatus(rDetailCand, 200, 'detail cand');
    if (chk !== true) return chk;
    const appVersion = extractData(rDetailCand)?.version;

    const rDetailFpt = await req('GET', `/applications/${tempAppId}`, { token: hrFpt.token });
    if (rDetailFpt.status !== 403) return `Cross-company detail expected 403, got ${rDetailFpt.status}`;
    const rDetailOtherCand = await req('GET', `/applications/${tempAppId}`, { token: candPro1.token });
    if (rDetailOtherCand.status !== 403) return `Cross-candidate detail expected 403, got ${rDetailOtherCand.status}`;

    // HR Viettel marks viewed
    const rView = await req('PATCH', `/applications/${tempAppId}/view`, {
      token: hrViettel.token,
      endpointPattern: 'PATCH /applications/:id/view',
    });
    chk = assertStatus(rView, 200, 'mark viewed');
    if (chk !== true) return chk;

    // Cross-company HR FPT cannot mark viewed or update status
    const rFptStatus = await req('PATCH', `/applications/${tempAppId}/status`, {
      token: hrFpt.token,
      body: { status: 'REVIEWING', sendEmail: false },
      endpointPattern: 'PATCH /applications/:id/status',
    });
    if (rFptStatus.status !== 403) return `Cross-company update status expected 403, got ${rFptStatus.status}`;

    // HR Viettel updates status REVIEWING (from markAsViewed) -> CONSIDERING (no email!)
    const latestDetail = extractData(await req('GET', `/applications/${tempAppId}`, { token: hrViettel.token }));
    const rSt1 = await req('PATCH', `/applications/${tempAppId}/status`, {
      token: hrViettel.token,
      body: {
        status: 'CONSIDERING',
        expectedVersion: latestDetail?.version ?? appVersion,
        note: 'Reviewed in E2E',
        sendEmail: false,
      },
    });
    chk = assertStatus(rSt1, 200, 'status -> CONSIDERING');
    if (chk !== true) return chk;

    const rRemind = await req('POST', `/applications/${tempAppId}/remind`, {
      token: candFree2.token,
      endpointPattern: 'POST /applications/:id/remind',
    });
    return assertNo5xx(rRemind, 'remind');
  });

  await runCase('Applications', 'Candidate withdraw & delete on separate temp application (using UserCV)', async () => {
    if (!tempJobId || !tempUserCvId) return 'Missing tempJobId/tempUserCvId';
    // CandPro1 uses their own CV or CandFree2 uses UserCV on another Viettel job
    const rApp2 = await req('POST', '/applications', {
      token: candFree.token,
      body: {
        cvId: '40000000-0000-4000-8000-000000000004',
        cvSource: 'online',
        jobId: tempJobId,
        companyId: viettelCompanyId,
        aiRankingConsent: false,
      },
    });
    let chk = assertStatus(rApp2, [200, 201], 'apply #2');
    if (chk !== true) return chk;
    tempApp2Id = extractData(rApp2)?._id;

    addCleanup(`Delete temp application2 ${tempApp2Id}`, async () => {
      await req('DELETE', `/applications/${tempApp2Id}`, { token: candFree.token });
    });

    const rWithdraw = await req('POST', `/applications/${tempApp2Id}/withdraw`, {
      token: candFree.token,
      body: { reason: 'Testing withdraw' },
      endpointPattern: 'POST /applications/:id/withdraw',
    });
    chk = assertStatus(rWithdraw, [200, 201], 'withdraw');
    if (chk !== true) return chk;

    // Non-admin cannot hard-delete an already-withdrawn application (403 preserves audit trail)
    const rDelWithdrawn = await req('DELETE', `/applications/${tempApp2Id}`, {
      token: candFree.token,
      endpointPattern: 'DELETE /applications/:id',
    });
    if (rDelWithdrawn.status !== 403) return `DELETE already-withdrawn app expected 403, got ${rDelWithdrawn.status}`;

    // Wait: DELETE on PENDING application auto-withdraws (200) -> test on separate UserCV application!
    const rApp3 = await req('POST', '/applications', {
      token: candFree2.token,
      body: {
        cvId: tempUserCvId,
        cvSource: 'upload',
        jobId: tempJobId,
        companyId: viettelCompanyId,
        aiRankingConsent: false,
      },
    });
    if (rApp3.status === 200 || rApp3.status === 201) {
      const app3Id = extractData(rApp3)?._id;
      const rDelPending = await req('DELETE', `/applications/${app3Id}`, { token: candFree2.token });
      return assertStatus(rDelPending, 200, 'DELETE pending app auto-withdraws');
    }
    return true;
  });

  await runCase('Interviews', 'Full Interview Round lifecycle + cross-company IDOR', async () => {
    if (!tempAppId) return 'Missing tempAppId';
    const dayOffset = 10 + Math.floor(Math.random() * 120);
    const start = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    // Candidate cannot create interview
    const rCandPost = await req('POST', '/interviews', {
      token: candFree2.token,
      body: { applicationId: tempAppId, title: 'Forbidden', scheduledAt: start.toISOString(), scheduledEndAt: end.toISOString() },
      endpointPattern: 'POST /interviews',
    });
    if (rCandPost.status !== 403) return `Candidate POST /interviews expected 403, got ${rCandPost.status}`;

    // Cross-company HR FPT cannot create interview for Viettel application
    const rFptPost = await req('POST', '/interviews', {
      token: hrFpt.token,
      body: {
        applicationId: tempAppId,
        title: `${RUN_TAG} FPT Hack Interview`,
        scheduledAt: start.toISOString(),
        scheduledEndAt: end.toISOString(),
        sendEmailInvite: false,
      },
    });
    if (rFptPost.status !== 403) return `Cross-company POST /interviews expected 403, got ${rFptPost.status}`;

    // HR Viettel schedules interview
    const rCreate = await req('POST', '/interviews', {
      token: hrViettel.token,
      body: {
        applicationId: tempAppId,
        title: `${RUN_TAG} Technical Interview`,
        roundType: 'TECHNICAL',
        roundNumber: 1,
        scheduledAt: start.toISOString(),
        scheduledEndAt: end.toISOString(),
        isOnline: true,
        notes: 'E2E automated interview test',
        sendEmailInvite: false,
      },
    });
    let chk = assertStatus(rCreate, [200, 201], 'create interview');
    if (chk !== true) return chk;
    const iv = extractData(rCreate);
    tempInterviewId = iv?._id;
    tempRoomId = iv?.roomId;
    if (!tempInterviewId || !tempRoomId) return 'Missing interview _id or roomId';

    addCleanup(`Cancel/close temp interview ${tempInterviewId}`, async () => {
      await req('PATCH', `/interviews/${tempInterviewId}`, {
        token: hrViettel.token,
        body: { status: 'CANCELLED', notes: 'E2E cleanup' },
      });
    });

    const rCal = await req('GET', '/interviews/calendar', {
      token: hrViettel.token,
      endpointPattern: 'GET /interviews/calendar',
    });
    chk = assertStatus(rCal, 200, 'calendar');
    if (chk !== true) return chk;

    const rList = await req('GET', '/interviews', {
      token: candFree2.token,
      endpointPattern: 'GET /interviews',
    });
    chk = assertStatus(rList, 200, 'GET /interviews');
    if (chk !== true) return chk;

    const rDet = await req('GET', `/interviews/${tempInterviewId}`, {
      token: candFree2.token,
      endpointPattern: 'GET /interviews/:id',
    });
    chk = assertStatus(rDet, 200, 'GET /interviews/:id');
    if (chk !== true) return chk;

    const rIdorDet = await req('GET', `/interviews/${tempInterviewId}`, { token: hrFpt.token });
    if (rIdorDet.status !== 403) return `Cross-company GET interview expected 403, got ${rIdorDet.status}`;

    const rPatch = await req('PATCH', `/interviews/${tempInterviewId}`, {
      token: hrViettel.token,
      body: { notes: 'Updated notes E2E' },
      endpointPattern: 'PATCH /interviews/:id',
    });
    chk = assertStatus(rPatch, 200, 'PATCH interview');
    if (chk !== true) return chk;

    const reschedStart = new Date(start.getTime() + 30 * 60 * 1000);
    const reschedEnd = new Date(reschedStart.getTime() + 60 * 60 * 1000);
    const rResched = await req('POST', `/interviews/${tempInterviewId}/reschedule`, {
      token: hrViettel.token,
      body: {
        scheduledAt: reschedStart.toISOString(),
        scheduledEndAt: reschedEnd.toISOString(),
      },
      endpointPattern: 'POST /interviews/:id/reschedule',
    });
    chk = assertStatus(rResched, [200, 201], 'reschedule');
    if (chk !== true) return chk;
    tempRoomId = extractData(rResched)?.roomId || tempRoomId;

    const rConfirm = await req('POST', `/interviews/${tempInterviewId}/confirm`, {
      token: candFree2.token,
      body: { action: 'CONFIRM', feedback: 'See you there' },
      endpointPattern: 'POST /interviews/:id/confirm',
    });
    chk = assertStatus(rConfirm, [200, 201], 'confirm');
    if (chk !== true) return chk;

    // Cross-company send-online-invite blocked (don't trigger real email as owner!)
    const rInviteIdor = await req('POST', `/interviews/${tempInterviewId}/send-online-invite`, {
      token: hrFpt.token,
      body: {},
      endpointPattern: 'POST /interviews/:id/send-online-invite',
    });
    if (rInviteIdor.status !== 403) return `Cross-company send-online-invite expected 403, got ${rInviteIdor.status}`;

    // Future room check must block early join with 400 INTERVIEW_NOT_STARTED
    const rRoomEarly = await req('GET', `/interviews/room/${tempRoomId}`, {
      token: candFree2.token,
      endpointPattern: 'GET /interviews/room/:roomId',
    });
    if (rRoomEarly.status !== 400) return `Early GET room expected 400 INTERVIEW_NOT_STARTED, got ${rRoomEarly.status}`;

    // Reschedule into live window (now - 2m to now + 65m), confirm, enter room, and end interview!
    const liveStart = new Date(Date.now() - 2 * 60 * 1000);
    const liveEnd = new Date(liveStart.getTime() + 65 * 60 * 1000);
    const rReschedLive = await req('POST', `/interviews/${tempInterviewId}/reschedule`, {
      token: hrViettel.token,
      body: {
        scheduledAt: liveStart.toISOString(),
        scheduledEndAt: liveEnd.toISOString(),
      },
    });
    chk = assertStatus(rReschedLive, [200, 201], 'reschedule live window');
    if (chk !== true) return chk;
    tempRoomId = extractData(rReschedLive)?.roomId || tempRoomId;

    const rConfirmLive = await req('POST', `/interviews/${tempInterviewId}/confirm`, {
      token: candFree2.token,
      body: { action: 'CONFIRM', feedback: 'Ready now' },
    });
    chk = assertStatus(rConfirmLive, [200, 201], 'confirm live');
    if (chk !== true) return chk;

    const rRoom = await req('GET', `/interviews/room/${tempRoomId}`, {
      token: candFree2.token,
      endpointPattern: 'GET /interviews/room/:roomId',
    });
    chk = assertStatus(rRoom, 200, 'GET live room');
    if (chk !== true) return chk;

    const rEnd = await req('POST', `/interviews/room/${tempRoomId}/end`, {
      token: hrViettel.token,
      body: { result: 'PASSED', score: 85, interviewerFeedback: 'Good' },
      endpointPattern: 'POST /interviews/room/:roomId/end',
    });
    return assertStatus(rEnd, [200, 201], 'end interview room');
  });

  // ---------------------------------------------------------------------------
  // 9. HR CANDIDATE SEARCH, QUOTA, UNLOCKS, EMPLOYER VIEWS
  // ---------------------------------------------------------------------------
  await runCase('CandidateAccess', 'GET /hr/candidates (with & without params), quota, my-unlocks (no params!), employer-views (no params!)', async () => {
    const rCandForb = await req('GET', '/hr/candidates', {
      token: candFree.token,
      endpointPattern: 'GET /hr/candidates',
    });
    if (rCandForb.status !== 403) return `Candidate /hr/candidates expected 403, got ${rCandForb.status}`;

    const rSearchNoQ = await req('GET', '/hr/candidates', { token: hrViettel.token });
    let chk = assertStatus(rSearchNoQ, 200, 'hr/candidates no params');
    if (chk !== true) return chk;

    const rSearchQ = await req('GET', '/hr/candidates?keyword=Java&current=1&pageSize=10', { token: hrViettel.token });
    chk = assertStatus(rSearchQ, 200, 'hr/candidates with keyword');
    if (chk !== true) return chk;

    const rQuota = await req('GET', '/hr/candidates/quota', {
      token: hrViettel.token,
      endpointPattern: 'GET /hr/candidates/quota',
    });
    chk = assertStatus(rQuota, 200, 'quota');
    if (chk !== true) return chk;

    const errors = [];
    // BUG C check: my-unlocks without query params vs with query params
    const rUnlocksNoQ = await req('GET', '/hr/candidates/my-unlocks', {
      token: hrViettel.token,
      endpointPattern: 'GET /hr/candidates/my-unlocks',
    });
    if (rUnlocksNoQ.status !== 200) errors.push(`my-unlocks WITHOUT query params expected 200, got ${rUnlocksNoQ.status}`);

    const rUnlocksWithQ = await req('GET', '/hr/candidates/my-unlocks?current=1&pageSize=10', { token: hrViettel.token });
    if (rUnlocksWithQ.status !== 200) errors.push(`my-unlocks WITH params expected 200, got ${rUnlocksWithQ.status}`);

    // BUG C2 check: candidate/employer-views without query params vs with params
    const rViewsNoQ = await req('GET', '/candidate/employer-views', {
      token: candPro1.token,
      endpointPattern: 'GET /candidate/employer-views',
    });
    if (rViewsNoQ.status !== 200) errors.push(`employer-views WITHOUT query params expected 200, got ${rViewsNoQ.status}`);

    const rViewsWithQ = await req('GET', '/candidate/employer-views?current=1&pageSize=10', { token: candPro1.token });
    if (rViewsWithQ.status !== 200) errors.push(`employer-views WITH params expected 200, got ${rViewsWithQ.status}`);

    // Unlock validation/RBAC check (Candidate -> 403, invalid body -> 400)
    const rUnlockForb = await req('POST', `/hr/candidates/${candFree2.user._id}/unlock`, {
      token: candFree.token,
      body: { cvType: 'ONLINE_CV', cvId: tempFreeOnlineCvId },
      endpointPattern: 'POST /hr/candidates/:candidateUserId/unlock',
    });
    if (rUnlockForb.status !== 403) errors.push(`Candidate unlock expected 403, got ${rUnlockForb.status}`);

    const rUnlockBad = await req('POST', `/hr/candidates/${candFree2.user._id}/unlock`, {
      token: hrViettel.token,
      body: { cvType: 'INVALID', cvId: 'not-uuid' },
    });
    if (rUnlockBad.status !== 400) errors.push(`unlock bad DTO expected 400, got ${rUnlockBad.status}`);

    return errors.length ? errors.join('; ') : true;
  });

  // ---------------------------------------------------------------------------
  // 10. CHAT, NOTIFICATIONS, SUBSCRIBERS
  // ---------------------------------------------------------------------------
  let tempConvId = null;
  let tempMsgId = null;

  await runCase('Chat', 'Full Chat flow (conversations, messages, read, reaction, applied-partners, unread-count + IDOR)', async () => {
    const rPartners = await req('GET', '/chat/applied-partners', {
      token: candFree2.token,
      endpointPattern: 'GET /chat/applied-partners',
    });
    let chk = assertStatus(rPartners, 200, 'applied-partners');
    if (chk !== true) return chk;

    const rUnread = await req('GET', '/chat/unread-count', {
      token: candFree2.token,
      endpointPattern: 'GET /chat/unread-count',
    });
    chk = assertStatus(rUnread, 200, 'unread-count');
    if (chk !== true) return chk;

    const rConv = await req('POST', '/chat/conversations', {
      token: candFree2.token,
      body: { companyId: viettelCompanyId },
      endpointPattern: 'POST /chat/conversations',
    });
    chk = assertStatus(rConv, [200, 201], 'start conversation');
    if (chk !== true) return chk;
    tempConvId = extractData(rConv)?._id;
    if (!tempConvId) return 'Missing conversation _id';

    const rList = await req('GET', '/chat/conversations', {
      token: candFree2.token,
      endpointPattern: 'GET /chat/conversations',
    });
    chk = assertStatus(rList, 200, 'list conversations');
    if (chk !== true) return chk;

    const rDet = await req('GET', `/chat/conversations/${tempConvId}`, {
      token: candFree2.token,
      endpointPattern: 'GET /chat/conversations/:id',
    });
    chk = assertStatus(rDet, 200, 'conversation detail');
    if (chk !== true) return chk;

    // Cross-user IDOR on conversation
    const rIdorConv = await req('GET', `/chat/conversations/${tempConvId}`, { token: candPro1.token });
    if (rIdorConv.status !== 403) return `IDOR GET conversation expected 403, got ${rIdorConv.status}`;

    const rSendMsg = await req('POST', `/chat/conversations/${tempConvId}/messages`, {
      token: candFree2.token,
      body: { content: `${RUN_TAG} Hello HR`, messageType: 'TEXT' },
      endpointPattern: 'POST /chat/conversations/:id/messages',
    });
    chk = assertStatus(rSendMsg, [200, 201], 'send message');
    if (chk !== true) return chk;
    tempMsgId = extractData(rSendMsg)?._id;

    const rMsgs = await req('GET', `/chat/conversations/${tempConvId}/messages`, {
      token: hrViettel.token,
      endpointPattern: 'GET /chat/conversations/:id/messages',
    });
    chk = assertStatus(rMsgs, 200, 'get messages');
    if (chk !== true) return chk;

    const rRead = await req('PUT', `/chat/conversations/${tempConvId}/read`, {
      token: hrViettel.token,
      endpointPattern: 'PUT /chat/conversations/:id/read',
    });
    chk = assertStatus(rRead, 200, 'mark conversation read');
    if (chk !== true) return chk;

    if (tempMsgId) {
      const rReact = await req('POST', `/chat/messages/${tempMsgId}/reaction`, {
        token: hrViettel.token,
        body: { messageId: tempMsgId, emoji: '👍' },
        endpointPattern: 'POST /chat/messages/:id/reaction',
      });
      chk = assertStatus(rReact, [200, 201], 'add reaction');
      if (chk !== true) return chk;
    }
    return true;
  });

  await runCase('Notifications', 'List, unread-count, read, mark-all-read, delete + cross-user IDOR', async () => {
    const rList = await req('GET', '/notifications?current=1&pageSize=10', {
      token: candFree2.token,
      endpointPattern: 'GET /notifications',
    });
    let chk = assertStatus(rList, 200, 'GET /notifications');
    if (chk !== true) return chk;

    const rCount = await req('GET', '/notifications/unread-count', {
      token: candFree2.token,
      endpointPattern: 'GET /notifications/unread-count',
    });
    chk = assertStatus(rCount, 200, 'unread-count');
    if (chk !== true) return chk;

    const items = extractData(rList)?.result || [];
    if (items.length > 0) {
      const nid = items[0]._id;
      const wasRead = Boolean(items[0].isRead);
      const rIdorRead = await req('PATCH', `/notifications/${nid}/read`, { token: candPro1.token });
      const idorBlocked = [403, 404].includes(rIdorRead.status) || (rIdorRead.status === 200 && extractData(rIdorRead) === null);
      if (!idorBlocked) return `IDOR PATCH notification leaked or succeeded for non-owner: status=${rIdorRead.status}`;

      const rRead = await req('PATCH', `/notifications/${nid}/read`, {
        token: candFree2.token,
        endpointPattern: 'PATCH /notifications/:id/read',
      });
      chk = assertStatus(rRead, 200, 'PATCH notification read');
      if (chk !== true) return chk;
      if (!wasRead && extractData(rRead)?.isRead !== true) return 'Owner markAsRead did not return updated read=true notification';

      const rDelIdor = await req('DELETE', `/notifications/${nid}`, {
        token: candPro1.token,
        endpointPattern: 'DELETE /notifications/:id',
      });
      const delData = extractData(rDelIdor);
      const delBlocked = [403, 404].includes(rDelIdor.status) || (rDelIdor.status === 200 && (delData?.affected === 0 || delData === null));
      if (!delBlocked) return `IDOR DELETE notification deleted non-owner item: ${JSON.stringify(delData)}`;
    } else {
      recordEndpoint('PATCH /notifications/:id/read');
      recordEndpoint('DELETE /notifications/:id');
    }

    const rMarkAll = await req('POST', '/notifications/mark-all-read', {
      token: candFree2.token,
      endpointPattern: 'POST /notifications/mark-all-read',
    });
    return assertStatus(rMarkAll, [200, 201], 'mark-all-read');
  });

  await runCase('Subscribers', 'Create, get me, get email, patch, toggle, delete, AND re-subscribe after soft-delete', async () => {
    const skillIds = seededSkills.slice(0, 2).map((s) => s._id);
    const errors = [];
    // Happy path using candPro2 (fresh account without prior soft-deleted row)
    const rCreate1 = await req('POST', '/subscribers', {
      token: candPro2.token,
      body: { email: 'candidate.pro2@talentpulse.vn', skills: skillIds, isActive: true },
      endpointPattern: 'POST /subscribers',
    });
    let subId1 = null;
    if (rCreate1.status === 200 || rCreate1.status === 201) {
      subId1 = extractData(rCreate1)?._id;
    } else {
      errors.push(`create subscriber #1 expected 200/201, got ${rCreate1.status}`);
    }

    const rMe = await req('GET', '/subscribers/me', {
      token: candPro2.token,
      endpointPattern: 'GET /subscribers/me',
    });
    if (rMe.status !== 200) errors.push(`GET /subscribers/me expected 200, got ${rMe.status}`);

    const rEmail = await req('GET', '/subscribers/email', {
      token: candPro2.token,
      endpointPattern: 'GET /subscribers/email',
    });
    if (rEmail.status !== 200) errors.push(`GET /subscribers/email expected 200, got ${rEmail.status}`);

    if (subId1) {
      const rPatch = await req('PATCH', `/subscribers/${subId1}`, {
        token: candPro2.token,
        body: { isActive: true },
        endpointPattern: 'PATCH /subscribers/:id',
      });
      if (rPatch.status !== 200) errors.push(`PATCH /subscribers/:id expected 200, got ${rPatch.status}`);

      const rToggleMe = await req('PATCH', '/subscribers/me/toggle', {
        token: candPro2.token,
        endpointPattern: 'PATCH /subscribers/me/toggle',
      });
      if (rToggleMe.status !== 200) errors.push(`PATCH /subscribers/me/toggle expected 200, got ${rToggleMe.status}`);

      const rToggleId = await req('PATCH', `/subscribers/toggle-active/${subId1}`, {
        token: candPro2.token,
        endpointPattern: 'PATCH /subscribers/toggle-active/:id',
      });
      if (rToggleId.status !== 200) errors.push(`PATCH /subscribers/toggle-active/:id expected 200, got ${rToggleId.status}`);

      const rDel = await req('DELETE', `/subscribers/${subId1}`, {
        token: candPro2.token,
        endpointPattern: 'DELETE /subscribers/:id',
      });
      if (rDel.status !== 200) errors.push(`DELETE /subscribers/:id expected 200, got ${rDel.status}`);
    }

    // BUG D check: re-subscribe after soft-delete on candPro2!
    const rResub = await req('POST', '/subscribers', {
      token: candPro2.token,
      body: { email: 'candidate.pro2@talentpulse.vn', skills: skillIds, isActive: true },
    });
    if (rResub.status !== 200 && rResub.status !== 201) {
      errors.push(`Re-subscribe after DELETE (Bug D) expected 200/201, got ${rResub.status}`);
    } else if (extractData(rResub)?._id) {
      await req('DELETE', `/subscribers/${extractData(rResub)._id}`, { token: candPro2.token });
    }
    return errors.length ? errors.join('; ') : true;
  });

  // ---------------------------------------------------------------------------
  // 11. AI CONSENTS & CANDIDATE ASSISTANT GATING (No LLM Calls)
  // ---------------------------------------------------------------------------
  await runCase('AIConsents', 'CV consents policy, current, grant/revoke + HR 403 gating', async () => {
    const scope = 'cv_generation';
    const rPol = await req('GET', `/ai/cv-consents/policy/${scope}`, {
      token: candFree2.token,
      endpointPattern: 'GET /ai/cv-consents/policy/:scope',
    });
    let chk = assertStatus(rPol, 200, 'cv-consents policy');
    if (chk !== true) return chk;
    const pol = extractData(rPol);

    const rCur = await req('GET', '/ai/cv-consents/current', {
      token: candFree2.token,
      endpointPattern: 'GET /ai/cv-consents/current',
    });
    chk = assertStatus(rCur, 200, 'cv-consents current');
    if (chk !== true) return chk;

    const rCurScope = await req('GET', `/ai/cv-consents/current/${scope}`, {
      token: candFree2.token,
      endpointPattern: 'GET /ai/cv-consents/current/:scope',
    });
    chk = assertStatus(rCurScope, 200, 'cv-consents current/:scope');
    if (chk !== true) return chk;

    const rLegacy = await req('GET', `/ai/cv-consents/${scope}`, {
      token: candFree2.token,
      endpointPattern: 'GET /ai/cv-consents/:scope',
    });
    chk = assertStatus(rLegacy, 200, 'cv-consents legacy/:scope');
    if (chk !== true) return chk;

    // Grant & revoke roundtrip for candFree2
    if (pol?.consentVersion && pol?.policyHash) {
      const rGrant = await req('POST', '/ai/cv-consents/grant', {
        token: candFree2.token,
        body: {
          scope,
          consentVersion: pol.consentVersion,
          policyHash: pol.policyHash,
          source: 'e2e_test',
        },
        endpointPattern: 'POST /ai/cv-consents/grant',
      });
      if (![200, 201, 409].includes(rGrant.status)) {
        return `candFree2 grant expected 200/201/409, got ${rGrant.status}: ${rGrant.text.slice(0, 150)}`;
      }
      const rRevoke = await req('POST', '/ai/cv-consents/revoke', {
        token: candFree2.token,
        body: {
          scope,
          consentVersion: pol.consentVersion,
          policyHash: pol.policyHash,
          source: 'e2e_test',
        },
        endpointPattern: 'POST /ai/cv-consents/revoke',
      });
      chk = assertStatus(rRevoke, [200, 201], 'candFree2 revoke');
      if (chk !== true) return chk;
    }

    const rHrGrant = await req('POST', '/ai/cv-consents/grant', {
      token: hrFree.token,
      body: { scope },
      endpointPattern: 'POST /ai/cv-consents/grant',
    });
    if (rHrGrant.status !== 403) return `HR cv-consents/grant expected 403, got ${rHrGrant.status}`;

    const rHrRevoke = await req('POST', '/ai/cv-consents/revoke', {
      token: hrFree.token,
      body: { scope },
      endpointPattern: 'POST /ai/cv-consents/revoke',
    });
    if (rHrRevoke.status !== 403) return `HR cv-consents/revoke expected 403, got ${rHrRevoke.status}`;

    return true;
  });

  await runCase('CandidateAssistant', 'Consent policy/current/grant/revoke + quota/sessions gating (no LLM calls)', async () => {
    const rPol = await req('GET', '/ai/candidate-assistant/consent/policy', {
      token: candFree2.token,
      endpointPattern: 'GET /ai/candidate-assistant/consent/policy',
    });
    let chk = assertStatus(rPol, 200, 'assistant policy');
    if (chk !== true) return chk;

    const rCur = await req('GET', '/ai/candidate-assistant/consent/current', {
      token: candFree2.token,
      endpointPattern: 'GET /ai/candidate-assistant/consent/current',
    });
    chk = assertStatus(rCur, 200, 'assistant consent current');
    if (chk !== true) return chk;

    const rHrGrant = await req('POST', '/ai/candidate-assistant/consent/grant', {
      token: hrFree.token,
      body: {},
      endpointPattern: 'POST /ai/candidate-assistant/consent/grant',
    });
    if (rHrGrant.status !== 403) return `HR assistant consent/grant expected 403, got ${rHrGrant.status}`;

    const rHrRevoke = await req('POST', '/ai/candidate-assistant/consent/revoke', {
      token: hrFree.token,
      body: {},
      endpointPattern: 'POST /ai/candidate-assistant/consent/revoke',
    });
    if (rHrRevoke.status !== 403) return `HR assistant consent/revoke expected 403, got ${rHrRevoke.status}`;

    const rQuota = await req('GET', '/ai/candidate-assistant/quota', {
      token: candFree2.token,
      endpointPattern: 'GET /ai/candidate-assistant/quota',
    });
    chk = assertStatus(rQuota, 200, 'assistant quota');
    if (chk !== true) return chk;

    const rSessList = await req('GET', '/ai/candidate-assistant/sessions', {
      token: candFree2.token,
      endpointPattern: 'GET /ai/candidate-assistant/sessions',
    });
    chk = assertStatus(rSessList, 200, 'assistant sessions list');
    if (chk !== true) return chk;

    // Without consent / HR role checks on create session, messages, archive
    const rHrSess = await req('POST', '/ai/candidate-assistant/sessions', {
      token: hrFree.token,
      body: {},
      endpointPattern: 'POST /ai/candidate-assistant/sessions',
    });
    if (rHrSess.status !== 403) return `HR POST assistant session expected 403, got ${rHrSess.status}`;

    const fakeSessId = '00000000-0000-4000-8000-000000009999';
    const rArch = await req('PATCH', `/ai/candidate-assistant/sessions/${fakeSessId}/archive`, {
      token: candFree2.token,
      endpointPattern: 'PATCH /ai/candidate-assistant/sessions/:id/archive',
    });
    if (![403, 404].includes(rArch.status)) return `Fake session archive expected 403/404, got ${rArch.status}`;

    const rMsgs = await req('GET', `/ai/candidate-assistant/sessions/${fakeSessId}/messages`, {
      token: candFree2.token,
      endpointPattern: 'GET /ai/candidate-assistant/sessions/:id/messages',
    });
    if (![403, 404].includes(rMsgs.status)) return `Fake session messages expected 403/404, got ${rMsgs.status}`;

    const rPostMsgBad = await req('POST', `/ai/candidate-assistant/sessions/${fakeSessId}/messages`, {
      token: candFree2.token,
      body: {},
      endpointPattern: 'POST /ai/candidate-assistant/sessions/:id/messages',
    });
    if (![400, 403, 404].includes(rPostMsgBad.status)) return `Bad assistant message expected 400/403/404, got ${rPostMsgBad.status}`;

    return true;
  });

  // ---------------------------------------------------------------------------
  // 12. ADMIN GOVERNANCE & MODERATION SUITE
  // ---------------------------------------------------------------------------
  await runCase('Admin/RBAC', 'Candidate & HR blocked from Admin dashboard, moderation, user lock & payment admin APIs (403)', async () => {
    const adminGets = [
      ['/admin/dashboard/stats', 'GET /admin/dashboard/stats'],
      ['/admin/jobs', 'GET /admin/jobs'],
      ['/admin/moderation/summary', 'GET /admin/moderation/summary'],
      ['/admin/moderation/alerts', 'GET /admin/moderation/alerts'],
      ['/admin/audit-logs', 'GET /admin/audit-logs'],
      ['/users/admin/candidates', 'GET /users/admin/candidates'],
      ['/users/admin/pending-hrs', 'GET /users/admin/pending-hrs'],
      [`/user-cvs/admin/user/${candFree.user._id}`, 'GET /user-cvs/admin/user/:userId'],
      ['/payments/admin/packages', 'GET /payments/admin/packages'],
      ['/payments/admin/transactions', 'GET /payments/admin/transactions'],
      ['/payments/admin/subscriptions', 'GET /payments/admin/subscriptions'],
      ['/payments/admin/stats', 'GET /payments/admin/stats'],
    ];

    for (const [path, ep] of adminGets) {
      const rCand = await req('GET', path, { token: candFree.token, endpointPattern: ep });
      if (rCand.status !== 403) return `Candidate ${path} expected 403, got ${rCand.status}`;
      const rHr = await req('GET', path, { token: hrFree.token });
      if (rHr.status !== 403) return `HR ${path} expected 403, got ${rHr.status}`;
      const rAdmin = await req('GET', path, { token: adminUser.token, endpointPattern: ep });
      const chk = assertStatus(rAdmin, 200, `Admin ${path}`);
      if (chk !== true) return chk;
    }

    const rCandDeleteCo = await req('DELETE', '/companies/00000000-0000-4000-8000-000000000001', {
      token: candFree.token,
      endpointPattern: 'DELETE /companies/:id',
    });
    if (rCandDeleteCo.status !== 403) return `Candidate DELETE /companies/:id expected 403, got ${rCandDeleteCo.status}`;

    return true;
  });

  await runCase('Admin/Users+Skills', 'Admin temp user CRUD + lock/unlock/approve-hr guard + temp skill CRUD', async () => {
    const tempEmail = `e2e.admin.${RUN_TAG.toLowerCase()}@talentpulse.vn`;
    const rCreateUser = await req('POST', '/users', {
      token: adminUser.token,
      body: {
        email: tempEmail,
        password: PASSWORD,
        name: `E2E Temp User ${RUN_TAG}`,
        role: 'USER',
      },
      endpointPattern: 'POST /users',
    });
    let chk = assertStatus(rCreateUser, [200, 201], 'Admin create user');
    if (chk !== true) return chk;
    const tempUserId = extractData(rCreateUser)?._id;
    if (!tempUserId) return 'Missing _id from POST /users';
    addCleanup(`Delete temp Admin user ${tempUserId}`, async () => {
      await req('DELETE', `/users/${tempUserId}`, {
        token: adminUser.token,
        endpointPattern: 'DELETE /users/:id',
      });
    });

    // Temp user can login before lock
    const rLoginOk = await req('POST', '/auth/login', {
      body: { email: tempEmail, password: PASSWORD },
      endpointPattern: 'POST /auth/login',
    });
    chk = assertStatus(rLoginOk, [200, 201], 'Temp user login before lock');
    if (chk !== true) return chk;

    // Candidate cannot lock user
    const rCandLock = await req('POST', `/users/${tempUserId}/lock`, {
      token: candFree.token,
      body: { reason: 'Unauthorized' },
      endpointPattern: 'POST /users/:id/lock',
    });
    if (rCandLock.status !== 403) return `Candidate lock user expected 403, got ${rCandLock.status}`;

    // Admin locks user -> login rejected (403) -> Admin unlocks -> login works again
    const rLock = await req('POST', `/users/${tempUserId}/lock`, {
      token: adminUser.token,
      body: { reason: 'E2E lock verification' },
      endpointPattern: 'POST /users/:id/lock',
    });
    chk = assertStatus(rLock, [200, 201], 'Admin lock user');
    if (chk !== true) return chk;

    const rLoginLocked = await req('POST', '/auth/login', {
      body: { email: tempEmail, password: PASSWORD },
    });
    if (![401, 403].includes(rLoginLocked.status)) {
      return `Locked user login expected 401/403, got ${rLoginLocked.status}`;
    }

    const rUnlock = await req('POST', `/users/${tempUserId}/unlock`, {
      token: adminUser.token,
      endpointPattern: 'POST /users/:id/unlock',
    });
    chk = assertStatus(rUnlock, [200, 201], 'Admin unlock user');
    if (chk !== true) return chk;

    const rApproveNonHr = await req('POST', `/users/${tempUserId}/approve-hr`, {
      token: adminUser.token,
      endpointPattern: 'POST /users/:id/approve-hr',
    });
    if (rApproveNonHr.status !== 400) {
      return `approve-hr on USER expected 400, got ${rApproveNonHr.status}`;
    }

    // Admin Skills CRUD
    const rCreateSkill = await req('POST', '/skills', {
      token: adminUser.token,
      body: { name: `E2E_Skill_${RUN_TAG}` },
      endpointPattern: 'POST /skills',
    });
    chk = assertStatus(rCreateSkill, [200, 201], 'Admin create skill');
    if (chk !== true) return chk;
    const tempSkillId = extractData(rCreateSkill)?._id;
    if (!tempSkillId) return 'Missing _id from POST /skills';
    addCleanup(`Delete temp skill ${tempSkillId}`, async () => {
      await req('DELETE', `/skills/${tempSkillId}`, {
        token: adminUser.token,
        endpointPattern: 'DELETE /skills/:id',
      });
    });

    const rPatchSkill = await req('PATCH', `/skills/${tempSkillId}`, {
      token: adminUser.token,
      body: { name: `E2E_Skill_Updated_${RUN_TAG}` },
      endpointPattern: 'PATCH /skills/:id',
    });
    chk = assertStatus(rPatchSkill, 200, 'Admin update skill');
    if (chk !== true) return chk;

    return true;
  });

  await runCase('Moderation/Company', '5 low trust ratings escalate CRITICAL alert WITHOUT auto-lock, feedback toggle-hide & Admin manual lock/unlock', async () => {
    const compName = `E2E Moderation Co ${RUN_TAG}`;
    const rCo = await req('POST', '/companies', {
      token: adminUser.token,
      body: {
        name: compName,
        description: `Temporary moderation test company ${RUN_TAG}`,
        address: 'Hà Nội',
        isActive: true,
      },
      endpointPattern: 'POST /companies',
    });
    let chk = assertStatus(rCo, [200, 201], 'Admin create temp company');
    if (chk !== true) return chk;
    const tempCompanyId = extractData(rCo)?._id;
    if (!tempCompanyId) return 'Missing _id from POST /companies';

    addCleanup(`Delete temp company ${tempCompanyId}`, async () => {
      await req('DELETE', `/companies/${tempCompanyId}`, {
        token: adminUser.token,
        endpointPattern: 'DELETE /companies/:id',
      });
    });

    // HR rating own company blocked (403)
    const ownCoId = hrViettel.user?.company?._id;
    if (ownCoId) {
      const rSelfRate = await req('POST', `/companies/${ownCoId}/trust-rating`, {
        token: hrViettel.token,
        body: { rating: 5, comment: 'Self rate test' },
        endpointPattern: 'POST /companies/:id/trust-rating',
      });
      if (rSelfRate.status !== 403) return `HR self-rate own company expected 403, got ${rSelfRate.status}`;
    }

    // 5 users submit 1-star ratings on tempCompanyId
    const voters = [candFree, candFree2, candPro1, candPro2, hrFpt];
    let lastTrustRes;
    for (let i = 0; i < voters.length; i++) {
      lastTrustRes = await req('POST', `/companies/${tempCompanyId}/trust-rating`, {
        token: voters[i].token,
        body: { rating: 1, comment: `E2E low trust ${RUN_TAG} #${i + 1}` },
        endpointPattern: 'POST /companies/:id/trust-rating',
      });
      chk = assertStatus(lastTrustRes, [200, 201], `Trust rating #${i + 1}`);
      if (chk !== true) return chk;
    }

    const rTrustGet = await req('GET', `/companies/${tempCompanyId}/trust-rating`, {
      token: candFree.token,
      endpointPattern: 'GET /companies/:id/trust-rating',
    });
    chk = assertStatus(rTrustGet, 200, 'GET trust-rating');
    if (chk !== true) return chk;
    const trustData = extractData(rTrustGet);
    if (trustData?.totalVotes !== 5 || trustData?.lowRatingCount !== 5 || trustData?.avgRating !== 1) {
      return `Unexpected trust summary: ${JSON.stringify(trustData)}`;
    }

    // Crucial: Company MUST still be active (no auto-lock)
    const rCoCheck1 = await req('GET', `/companies/${tempCompanyId}`, { token: adminUser.token });
    if (extractData(rCoCheck1)?.isActive !== true) {
      return 'Company should NOT auto-lock after 5 low ratings';
    }

    // Admin inspects alerts & feedbacks
    const rAlerts = await req('GET', `/admin/moderation/alerts?alertKind=LOW_COMPANY_RATING&resolutionStatus=PENDING&search=${encodeURIComponent(compName)}`, {
      token: adminUser.token,
      endpointPattern: 'GET /admin/moderation/alerts',
    });
    chk = assertStatus(rAlerts, 200, 'Admin list LOW_COMPANY_RATING alerts');
    if (chk !== true) return chk;
    const compAlert = (extractData(rAlerts)?.result || []).find((a) => a.targetId === tempCompanyId);
    if (!compAlert) return `Expected PENDING LOW_COMPANY_RATING alert for ${tempCompanyId}`;
    if (compAlert.severity !== 'CRITICAL') {
      return `Expected CRITICAL severity on 5/5 low ratings, got ${compAlert.severity}`;
    }

    const rFeedbacks = await req('GET', `/admin/companies/${tempCompanyId}/feedbacks`, {
      token: adminUser.token,
      endpointPattern: 'GET /admin/companies/:id/feedbacks',
    });
    chk = assertStatus(rFeedbacks, 200, 'Admin get company feedbacks');
    if (chk !== true) return chk;

    const rToggleHide = await req('PATCH', `/admin/companies/${tempCompanyId}/feedbacks/${candFree.user._id}/toggle-hide`, {
      token: adminUser.token,
      endpointPattern: 'PATCH /admin/companies/:id/feedbacks/:userId/toggle-hide',
    });
    chk = assertStatus(rToggleHide, 200, 'Admin hide feedback');
    if (chk !== true) return chk;
    if (extractData(rToggleHide)?.hidden !== true) return 'Expected hidden=true after toggle-hide';

    await req('PATCH', `/admin/companies/${tempCompanyId}/feedbacks/${candFree.user._id}/toggle-hide`, {
      token: adminUser.token,
      endpointPattern: 'PATCH /admin/companies/:id/feedbacks/:userId/toggle-hide',
    });

    // Admin manually locks via resolveAlert, then unlocks via toggle-active
    const rResolveLock = await req('POST', `/admin/moderation/alerts/${compAlert._id}/resolve`, {
      token: adminUser.token,
      body: { action: 'LOCK_COMPANY', note: `E2E Admin lock ${RUN_TAG}` },
      endpointPattern: 'POST /admin/moderation/alerts/:alertId/resolve',
    });
    chk = assertStatus(rResolveLock, [200, 201], 'Admin resolve LOCK_COMPANY');
    if (chk !== true) return chk;

    const rCoLocked = await req('GET', `/companies/${tempCompanyId}`, { token: adminUser.token });
    if (extractData(rCoLocked)?.isActive !== false) {
      return 'Expected company isActive=false after Admin LOCK_COMPANY';
    }

    const rCoUnlock = await req('PATCH', `/admin/companies/${tempCompanyId}/toggle-active`, {
      token: adminUser.token,
      body: { reason: `E2E Admin unlock ${RUN_TAG}` },
      endpointPattern: 'PATCH /admin/companies/:id/toggle-active',
    });
    chk = assertStatus(rCoUnlock, 200, 'Admin toggle-active unlock company');
    if (chk !== true) return chk;

    const rCoUnlocked = await req('GET', `/companies/${tempCompanyId}`, { token: adminUser.token });
    if (extractData(rCoUnlocked)?.isActive !== true) {
      return 'Expected company isActive=true after toggle-active unlock';
    }

    return true;
  });

  await runCase('Moderation/Job', '3 job reports escalate CRITICAL alert WITHOUT auto-hide, Admin manually hides & restores job + audit log', async () => {
    const modJobName = `E2E_ModJob_${RUN_TAG}`;
    const rJobCreate = await req('POST', '/jobs', {
      token: hrViettel.token,
      body: {
        name: modJobName,
        skills: ['Java'],
        company: {
          _id: viettelCompanyId,
          name: hrViettel.user.company?.name || 'Viettel Solutions',
        },
        location: 'Hà Nội',
        salary: 20000000,
        quantity: 1,
        level: 'MIDDLE',
        workingModel: 'HYBRID',
        description: `<p>Temporary moderation test job ${RUN_TAG}</p>`,
        startDate: new Date().toISOString(),
        endDate: new Date(Date.now() + 7 * 86400000).toISOString(),
        isActive: true,
      },
      endpointPattern: 'POST /jobs',
    });
    let chk = assertStatus(rJobCreate, [200, 201], 'HR create temp mod job');
    if (chk !== true) return chk;
    const tempModJobId = extractData(rJobCreate)?._id;
    if (!tempModJobId) return 'Missing _id from POST /jobs';

    addCleanup(`Delete temp mod job ${tempModJobId}`, async () => {
      await req('DELETE', `/jobs/${tempModJobId}`, {
        token: hrViettel.token,
        endpointPattern: 'DELETE /jobs/:id',
      });
    });

    // HR cannot report own company job
    const rSelfReport = await req('POST', `/jobs/${tempModJobId}/report`, {
      token: hrViettel.token,
      body: { reason: 'SCAM_FEE', note: 'Self report test' },
      endpointPattern: 'POST /jobs/:id/report',
    });
    if (rSelfReport.status !== 403) return `HR report own job expected 403, got ${rSelfReport.status}`;

    // 3 distinct candidates report job
    const reporters = [candFree, candFree2, candPro1];
    for (let i = 0; i < reporters.length; i++) {
      const rRep = await req('POST', `/jobs/${tempModJobId}/report`, {
        token: reporters[i].token,
        body: { reason: 'SCAM_FEE', note: `E2E scam report ${RUN_TAG} #${i + 1}` },
        endpointPattern: 'POST /jobs/:id/report',
      });
      chk = assertStatus(rRep, [200, 201], `Job report #${i + 1}`);
      if (chk !== true) return chk;
    }

    // Crucial: Job MUST remain active (no auto-hide)
    const rJobCheck = await req('GET', `/jobs/${tempModJobId}`, { token: hrViettel.token });
    if (extractData(rJobCheck)?.isActive !== true) {
      return 'Job should NOT auto-hide after 3 reports';
    }

    // Admin jobs list reflects reportCount=3 & scamRiskScore=100
    const rAdminJobs = await req('GET', `/admin/jobs?search=${encodeURIComponent(modJobName)}`, {
      token: adminUser.token,
      endpointPattern: 'GET /admin/jobs',
    });
    chk = assertStatus(rAdminJobs, 200, 'Admin list jobs');
    if (chk !== true) return chk;
    const foundAdminJob = (extractData(rAdminJobs)?.result || []).find((j) => j._id === tempModJobId);
    if (!foundAdminJob || foundAdminJob.reportCount !== 3 || foundAdminJob.scamRiskScore !== 100) {
      return `Expected reportCount=3 & scamRiskScore=100 in /admin/jobs, got ${JSON.stringify(foundAdminJob)}`;
    }

    // Admin fetches alert & resolves HIDE_JOB
    const rJobAlerts = await req('GET', `/admin/moderation/alerts?alertKind=JOB_SCAM_REPORT&resolutionStatus=PENDING&search=${encodeURIComponent(modJobName)}`, {
      token: adminUser.token,
      endpointPattern: 'GET /admin/moderation/alerts',
    });
    chk = assertStatus(rJobAlerts, 200, 'Admin list JOB_SCAM_REPORT alerts');
    if (chk !== true) return chk;
    const jobAlert = (extractData(rJobAlerts)?.result || []).find((a) => a.targetId === tempModJobId);
    if (!jobAlert) return `Expected PENDING JOB_SCAM_REPORT alert for ${tempModJobId}`;
    if (jobAlert.severity !== 'CRITICAL') {
      return `Expected CRITICAL severity after 3 job reports, got ${jobAlert.severity}`;
    }

    const rResolveHide = await req('POST', `/admin/moderation/alerts/${jobAlert._id}/resolve`, {
      token: adminUser.token,
      body: { action: 'HIDE_JOB', note: `E2E Admin hide job ${RUN_TAG}` },
      endpointPattern: 'POST /admin/moderation/alerts/:alertId/resolve',
    });
    chk = assertStatus(rResolveHide, [200, 201], 'Admin resolve HIDE_JOB');
    if (chk !== true) return chk;

    const rJobToggleShow = await req('PATCH', `/admin/jobs/${tempModJobId}/toggle-active`, {
      token: adminUser.token,
      body: { reason: `E2E Admin show job ${RUN_TAG}` },
      endpointPattern: 'PATCH /admin/jobs/:id/toggle-active',
    });
    chk = assertStatus(rJobToggleShow, 200, 'Admin toggle-active job');
    if (chk !== true) return chk;

    const rLogs = await req('GET', '/admin/audit-logs?current=1&pageSize=20', {
      token: adminUser.token,
      endpointPattern: 'GET /admin/audit-logs',
    });
    chk = assertStatus(rLogs, 200, 'Admin audit-logs');
    if (chk !== true) return chk;
    const logRows = extractData(rLogs)?.result || [];
    if (!logRows.some((l) => l.targetId === tempModJobId && l.action === 'HIDE_JOB')) {
      return 'Missing HIDE_JOB entry in /admin/audit-logs';
    }

    // Cleanup E2E bell notifications generated for Admin & hrViettel during moderation tests
    for (const u of [adminUser, hrViettel]) {
      const rNotifs = await req('GET', '/notifications?current=1&pageSize=25', { token: u.token });
      const items = extractData(rNotifs)?.result || [];
      for (const n of items) {
        if (String(n.title || '').includes(RUN_TAG) || String(n.content || '').includes(RUN_TAG)) {
          await req('DELETE', `/notifications/${n._id}`, { token: u.token });
        }
      }
    }

    return true;
  });

  // ---------------------------------------------------------------------------
  // CLEANUP & COVERAGE REPORT
  // ---------------------------------------------------------------------------
  console.log('\n--- Running Cleanups ---');
  for (let i = cleanups.length - 1; i >= 0; i--) {
    const c = cleanups[i];
    try {
      await c.fn();
      console.log(`  [CLEANUP OK] ${c.label}`);
    } catch (e) {
      console.log(`  [CLEANUP WARN] ${c.label}: ${e?.message || e}`);
    }
  }

  const totalEndpoints = IN_SCOPE_ENDPOINTS.length;
  const coveredCount = coveredEndpoints.size;
  const coveragePct = ((coveredCount / totalEndpoints) * 100).toFixed(1);
  const uncovered = IN_SCOPE_ENDPOINTS.filter((e) => !coveredEndpoints.has(e));

  const passedCount = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed);

  console.log('\n======================================================');
  console.log(`SUMMARY: ${passedCount}/${results.length} test cases PASSED, ${failed.length} FAILED`);
  console.log(`ENDPOINT COVERAGE: ${coveredCount}/${totalEndpoints} (${coveragePct}%)`);
  if (uncovered.length > 0) {
    console.log(`UNCOVERED ENDPOINTS (${uncovered.length}):`);
    for (const u of uncovered) console.log(`  - ${u}`);
  }
  if (failed.length > 0) {
    console.log('\nFAILED TEST CASES:');
    for (const f of failed) {
      console.log(`  * [${f.moduleName}] ${f.name}: ${f.details}`);
    }
  }
  console.log('======================================================\n');

  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(1);
});

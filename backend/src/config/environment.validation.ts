const ALLOWED_LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;

export interface ServiceJwtConfig {
  issuer: string;
  audience: string;
  algorithm: 'RS256' | 'ES256';
  ttlSeconds: number;
  keyId?: string;
  subject: string;
}

function parseBoolean(
  value: unknown,
  fallback: boolean,
  variableName: string,
): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new Error(`${variableName} must be true or false`);
}

function parsePort(value: unknown): number {
  if (value === undefined || value === null || value === '') return 5432;

  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be an integer between 1 and 65535');
  }
  return port;
}

/**
 * Validates deployment configuration without loading or generating key material.
 * Phase 1 owns private-key storage, rotation and token signing.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnv = String(config.NODE_ENV ?? 'development')
    .trim()
    .toLowerCase();

  if (['staging', 'demo', 'production'].includes(nodeEnv)) {
    for (const secretName of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
      if (!String(config[secretName] ?? '').trim()) {
        throw new Error(
          `${secretName} is required when NODE_ENV is staging, demo, or production`,
        );
      }
    }
  }

  const synchronize = parseBoolean(
    config.DB_SYNCHRONIZE,
    nodeEnv !== 'production',
    'DB_SYNCHRONIZE',
  );
  const redisEnabled = parseBoolean(
    config.REDIS_ENABLED,
    true,
    'REDIS_ENABLED',
  );
  const runBackgroundJobs = parseBoolean(
    config.RUN_BACKGROUND_JOBS,
    true,
    'RUN_BACKGROUND_JOBS',
  );
  const rawLogLevel = config.LOG_LEVEL;
  const logLevel =
    rawLogLevel === undefined || rawLogLevel === null || rawLogLevel === ''
      ? 'info'
      : String(rawLogLevel).trim().toLowerCase();
  if (
    !ALLOWED_LOG_LEVELS.includes(logLevel as typeof ALLOWED_LOG_LEVELS[number])
  ) {
    throw new Error(
      `LOG_LEVEL must be one of: ${ALLOWED_LOG_LEVELS.join(', ')}`,
    );
  }
  const logDir = String(config.LOG_DIR ?? '').trim();
  if (logDir && (logDir.length > 512 || /[\r\n\0]/.test(logDir))) {
    throw new Error('LOG_DIR must be a bounded directory path');
  }
  const logFileEnabled = parseBoolean(
    config.LOG_FILE_ENABLED,
    true,
    'LOG_FILE_ENABLED',
  );
  const metricsBearerToken = String(config.METRICS_BEARER_TOKEN ?? '').trim();
  if (
    metricsBearerToken &&
    (metricsBearerToken.length > 512 || /[\s\r\n\0]/.test(metricsBearerToken))
  ) {
    throw new Error(
      'METRICS_BEARER_TOKEN must be a bounded token without whitespace',
    );
  }
  const port = parsePort(config.DB_PORT);
  const consentVersion = String(
    config.AI_CV_CONSENT_VERSION ?? 'phase0-v1',
  ).trim();
  const consentPolicyHash = String(config.AI_CV_CONSENT_POLICY_HASH ?? '')
    .trim()
    .toLowerCase();
  const generationConsentVersion = String(
    config.AI_CV_GENERATION_CONSENT_VERSION ?? 'phase1-v1',
  ).trim();
  const generationConsentPolicyHash = String(
    config.AI_CV_GENERATION_CONSENT_POLICY_HASH ?? '',
  )
    .trim()
    .toLowerCase();

  if (nodeEnv === 'production' && synchronize) {
    throw new Error('DB_SYNCHRONIZE must be false in production');
  }

  if (
    ['staging', 'demo'].includes(nodeEnv) &&
    !String(config.DB_SSL_CA_FILE ?? '').trim()
  ) {
    throw new Error(
      'DB_SSL_CA_FILE is required when NODE_ENV is staging or demo',
    );
  }

  if (!/^\w[\w.-]{0,79}$/.test(consentVersion)) {
    throw new Error(
      'AI_CV_CONSENT_VERSION must be a simple version with at most 80 characters',
    );
  }
  if (consentPolicyHash && !/^[a-f0-9]{64}$/.test(consentPolicyHash)) {
    throw new Error('AI_CV_CONSENT_POLICY_HASH must be a SHA-256 hex digest');
  }
  if (!/^\w[\w.-]{0,79}$/.test(generationConsentVersion)) {
    throw new Error(
      'AI_CV_GENERATION_CONSENT_VERSION must be a simple version with at most 80 characters',
    );
  }
  if (
    generationConsentPolicyHash &&
    !/^[a-f0-9]{64}$/.test(generationConsentPolicyHash)
  ) {
    throw new Error(
      'AI_CV_GENERATION_CONSENT_POLICY_HASH must be a SHA-256 hex digest',
    );
  }

  const serviceAuthKeys = [
    'AI_SERVICE_URL',
    'AI_SERVICE_ISSUER',
    'AI_SERVICE_AUDIENCE',
    'AI_SERVICE_JWT_ALGORITHM',
    'AI_SERVICE_JWT_TTL_SECONDS',
    'AI_SERVICE_JWT_PRIVATE_KEY',
  ];
  const hasServiceAuthConfig = serviceAuthKeys.some(
    (key) => config[key] != null,
  );
  const configuredServiceSubject = String(
    config.AI_SERVICE_JWT_SUBJECT ?? 'talentpulse-backend',
  );
  const serviceSubject = configuredServiceSubject.trim();
  if (
    (hasServiceAuthConfig ||
      ['local', 'development', 'test'].includes(nodeEnv)) &&
    (!serviceSubject ||
      serviceSubject.length > 128 ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(serviceSubject))
  ) {
    throw new Error(
      'AI_SERVICE_JWT_SUBJECT must be a non-empty bounded service subject',
    );
  }

  if (hasServiceAuthConfig) {
    const serviceUrl = String(config.AI_SERVICE_URL ?? '').trim();
    const issuer = String(config.AI_SERVICE_ISSUER ?? '').trim();
    const audience = String(config.AI_SERVICE_AUDIENCE ?? '').trim();
    const algorithm = String(config.AI_SERVICE_JWT_ALGORITHM ?? '');
    const ttlSeconds = Number(config.AI_SERVICE_JWT_TTL_SECONDS);

    if (serviceUrl && !/^https:\/\/[^\s]+$/.test(serviceUrl)) {
      throw new Error('AI_SERVICE_URL must use HTTPS');
    }
    if (
      !issuer ||
      !audience ||
      !['RS256', 'ES256'].includes(algorithm) ||
      !String(config.AI_SERVICE_JWT_PRIVATE_KEY ?? '').trim()
    ) {
      throw new Error(
        'AI service JWT requires issuer, audience and RS256/ES256 algorithm',
      );
    }
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0 || ttlSeconds > 300) {
      throw new Error(
        'AI_SERVICE_JWT_TTL_SECONDS must be an integer between 1 and 300',
      );
    }
  }

  const jobIndexScope = String(
    config.AI_JOB_INDEX_SCOPE ?? 'jobs:index',
  ).trim();
  if (
    !jobIndexScope ||
    jobIndexScope.length > 128 ||
    /\s/.test(jobIndexScope)
  ) {
    throw new Error(
      'AI_JOB_INDEX_SCOPE must be a non-empty scope without whitespace',
    );
  }

  const maxTimeoutMs = ['local', 'development', 'test'].includes(nodeEnv)
    ? 180000
    : 30000;
  const timeoutMs =
    config.AI_SERVICE_TIMEOUT_MS == null
      ? 10000
      : Number(config.AI_SERVICE_TIMEOUT_MS);
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > maxTimeoutMs
  ) {
    throw new Error(
      `AI_SERVICE_TIMEOUT_MS must be an integer between 100 and ${maxTimeoutMs}`,
    );
  }

  const representationVersion = String(
    config.AI_JOB_INDEX_REPRESENTATION_VERSION ?? 'demo-v1',
  ).trim();
  if (
    !representationVersion ||
    representationVersion.length > 128 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(representationVersion)
  ) {
    throw new Error(
      'AI_JOB_INDEX_REPRESENTATION_VERSION must be a bounded version without whitespace',
    );
  }

  const turnTtlRaw = String(config.CLOUDFLARE_TURN_TTL_SECONDS ?? '').trim();
  if (turnTtlRaw) {
    const turnTtl = Number(turnTtlRaw);
    if (!Number.isInteger(turnTtl) || turnTtl < 60 || turnTtl > 86400) {
      throw new Error(
        'CLOUDFLARE_TURN_TTL_SECONDS must be an integer between 60 and 86400',
      );
    }
  }

  const orsApiKey = String(config.ORS_API_KEY ?? '').trim();
  if (
    orsApiKey &&
    (orsApiKey.length > 512 || /[\s\r\n\0]/.test(orsApiKey))
  ) {
    throw new Error('ORS_API_KEY must be a bounded token without whitespace');
  }

  const orsBaseUrl = String(config.ORS_BASE_URL ?? '').trim();
  if (orsBaseUrl && !/^https?:\/\/[^\s]+$/.test(orsBaseUrl)) {
    throw new Error('ORS_BASE_URL must be a valid HTTP or HTTPS URL');
  }

  const osrmBaseUrl = String(config.OSRM_BASE_URL ?? '').trim();
  if (osrmBaseUrl && !/^https?:\/\/[^\s]+$/.test(osrmBaseUrl)) {
    throw new Error('OSRM_BASE_URL must be a valid HTTP or HTTPS URL');
  }

  return {
    ...config,
    NODE_ENV: nodeEnv,
    DB_PORT: port,
    DB_SYNCHRONIZE: String(synchronize),
    REDIS_ENABLED: String(redisEnabled),
    RUN_BACKGROUND_JOBS: String(runBackgroundJobs),
    LOG_LEVEL: logLevel,
    LOG_FILE_ENABLED: String(logFileEnabled),
    ...(logDir ? { LOG_DIR: logDir } : {}),
    ...(metricsBearerToken ? { METRICS_BEARER_TOKEN: metricsBearerToken } : {}),
    ...(orsApiKey ? { ORS_API_KEY: orsApiKey } : {}),
    ...(orsBaseUrl ? { ORS_BASE_URL: orsBaseUrl } : {}),
    ...(osrmBaseUrl ? { OSRM_BASE_URL: osrmBaseUrl } : {}),
    AI_CV_CONSENT_VERSION: consentVersion,
    AI_CV_GENERATION_CONSENT_VERSION: generationConsentVersion,
    AI_SERVICE_JWT_SUBJECT: serviceSubject,
    AI_SERVICE_TIMEOUT_MS: timeoutMs,
    AI_JOB_INDEX_SCOPE: jobIndexScope,
    AI_JOB_INDEX_REPRESENTATION_VERSION: representationVersion,
    ...(consentPolicyHash
      ? { AI_CV_CONSENT_POLICY_HASH: consentPolicyHash }
      : {}),
    ...(generationConsentPolicyHash
      ? { AI_CV_GENERATION_CONSENT_POLICY_HASH: generationConsentPolicyHash }
      : {}),
  };
}

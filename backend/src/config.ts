import { resolve } from 'node:path';

export interface Config {
  host: string;
  port: number;
  dbPath: string;
  jwtSecret: string;
  /** `true` reflects any origin (dev default); otherwise an allow-list. */
  corsOrigins: true | string[];
  logger: boolean;
  /** Pino level: debug, info, warn, error. Request lines are logged at info. */
  logLevel: string;
  /** Built web app to serve at /, if present. */
  webDist: string | null;
  /** Serve /api/openapi.json. Off by default in production to save memory. */
  apiDocs: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const jwtSecret = env.JWT_SECRET ?? (production ? undefined : 'dev-only-insecure-secret');
  if (!jwtSecret) throw new Error('JWT_SECRET must be set when NODE_ENV=production');

  return {
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 8080),
    dbPath: env.DATABASE_PATH ?? './questlog.db',
    jwtSecret,
    corsOrigins: env.CORS_ORIGINS ? env.CORS_ORIGINS.split(',').map((o) => o.trim()) : true,
    logger: env.LOG !== 'false',
    logLevel: env.LOG_LEVEL ?? 'info',
    webDist: env.WEB_DIST ? resolve(env.WEB_DIST) : new URL('../../web/dist', import.meta.url).pathname,
    apiDocs: env.API_DOCS ? env.API_DOCS === 'true' : !production,
  };
}

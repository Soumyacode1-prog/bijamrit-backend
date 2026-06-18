import dotenv from 'dotenv';
dotenv.config();

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}
function optional(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

export const env = {
  port: parseInt(optional('PORT', '4000'), 10),
  nodeEnv: optional('NODE_ENV', 'development'),
  isProd: optional('NODE_ENV', 'development') === 'production',

  clientOrigins: optional('CLIENT_ORIGIN', 'http://localhost:8080')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  databaseUrl: required('DATABASE_URL'),

  accessTokenSecret: required('ACCESS_TOKEN_SECRET'),
  accessTokenTtl: optional('ACCESS_TOKEN_TTL', '15m'),
  refreshTokenTtlDays: parseInt(optional('REFRESH_TOKEN_TTL_DAYS', '30'), 10),
  cookieDomain: optional('COOKIE_DOMAIN') || undefined,
  cookieSameSite: (optional('COOKIE_SAMESITE', 'lax') as 'lax' | 'strict' | 'none'),

  googleClientId: optional('GOOGLE_CLIENT_ID'),

  razorpayKeyId: optional('RAZORPAY_KEY_ID'),
  razorpayKeySecret: optional('RAZORPAY_KEY_SECRET'),
  razorpayWebhookSecret: optional('RAZORPAY_WEBHOOK_SECRET'),

  smtpHost: optional('SMTP_HOST'),
  smtpPort: parseInt(optional('SMTP_PORT', '587'), 10),
  smtpUser: optional('SMTP_USER'),
  smtpPass: optional('SMTP_PASS'),
  mailFrom: optional('MAIL_FROM', 'Bijamrit <no-reply@bijamrit.com>'),

  otpTtlMin: parseInt(optional('OTP_TTL_MIN', '10'), 10),
};

export const REFRESH_COOKIE = 'bij_rt';

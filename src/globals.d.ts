declare namespace NodeJS {
  interface ProcessEnv {
    ADMIN_DASHBOARD_ID?: string;
    ADMIN_DASHBOARD_PASSWORD?: string;
    ADMIN_SESSION_SECRET?: string;
    ADMIN_USER_IDS?: string;
    ALLOWED_HOSTS?: string;
    ALLOWED_ORIGINS?: string;
    AZURE_TRANSLATOR_KEY?: string;
    AZURE_TRANSLATOR_REGION?: string;
    DEEPSEEK_API_KEY?: string;
    DEEPSEEK_TRANSLATE_MODEL?: string;
    EMAIL_FROM?: string;
    ENCRYPTION_KEY?: string;
    ENCRYPTION_SALT?: string;
    JWT_SECRET?: string;
    MUSETTER_ADMIN_SECRET?: string;
    MUSETTER_INTERNAL_ORIGIN?: string;
    MYMEMORY_EMAIL?: string;
    NEXT_PUBLIC_BASE_URL?: string;
    NEXT_PUBLIC_VAPID_PUBLIC_KEY?: string;
    NEXT_RUNTIME?: string;
    PASSWORD_PEPPER?: string;
    RATE_LIMIT_ENABLED?: string;
    REDIS_URL?: string;
    RESEND_API_KEY?: string;
    SIK_MAX_USER_UPLOAD_BYTES?: string;
    SMTP_HOST?: string;
    SMTP_PASS?: string;
    SMTP_PORT?: string;
    SMTP_USER?: string;
    TRUSTED_PROXIES?: string;
    TRUST_PROXY_HEADERS?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_PUBLIC_KEY?: string;
    VAPID_SUBJECT?: string;
  }
}

interface Storage {
  accessToken?: string;
  avatarUrl?: string;
  displayName?: string;
  notif_count?: string;
  profileUpdated?: string;
  showMirrorPosts?: string;
  userId?: string;
  username?: string;
  user_avatar?: string;
}

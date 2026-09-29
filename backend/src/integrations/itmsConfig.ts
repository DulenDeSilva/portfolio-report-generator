export interface ItmsConfig {
  baseUrl: string;
  entityName: string;
  username?: string;
  password?: string;
}

/** Load ITMS connection settings from environment variables. */
export function loadItmsConfig(): ItmsConfig {
  // Prefer ITMS_BASE_URL from .env. Default is local ITMS only.
  const baseUrl = (process.env.ITMS_BASE_URL ?? "http://127.0.0.1:3001/api").replace(/\/$/, "");
  return {
    baseUrl,
    entityName:
      process.env.ENTITY_NAME?.trim() || "The Mercantile Service Provident Society",
    username: process.env.ITMS_USERNAME?.trim() || undefined,
    password: process.env.ITMS_PASSWORD || undefined,
  };
}

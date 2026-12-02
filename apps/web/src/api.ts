// Empty in local dev (Vite proxies /api); the server's public URL in production.
export const API_URL: string = import.meta.env.VITE_API_URL ?? ''

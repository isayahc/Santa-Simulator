// The project ID is public. Read the ingest credential only in the webhook.
export function projectId() {
  const id = process.env.MS_PROJECT_ID?.trim();
  return process.env.VERCEL_ENV === 'production' && /^[a-zA-Z0-9_-]{1,128}$/.test(id || '')
    ? id
    : '';
}

export function publicLine() {
  const line = process.env.LINQ_PHONE_NUMBER?.trim();
  return /^\+[1-9]\d{6,14}$/.test(line || '') ? line : '';
}

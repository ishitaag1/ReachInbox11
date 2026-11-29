const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/**
 * Pulls every email address out of a CSV / TXT file, whatever its shape:
 * one-per-line, comma separated, or a CSV with an "email" column among others.
 * Lower-cased and de-duplicated, original order kept.
 */
export function extractEmails(text: string): string[] {
  const seen = new Set<string>();
  for (const m of text.matchAll(EMAIL_RE)) seen.add(m[0].toLowerCase());
  return [...seen];
}

export const isEmail = (s: string) => /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(s.trim());

export async function readEmailsFromFile(file: File): Promise<string[]> {
  if (file.size > 5 * 1024 * 1024) throw new Error('File is larger than 5 MB');
  return extractEmails(await file.text());
}

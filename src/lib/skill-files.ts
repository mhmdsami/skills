export type PrivateSkillFile = { path: string; content: string };

export const skillFileLimits = { maxFiles: 100, maxFileBytes: 200_000, maxTotalBytes: 1_000_000, maxPathLength: 150 };

const SEGMENT = /^[A-Za-z0-9._@+-]+$/;

export function validFilePath(path: string): boolean {
  if (!path || path.length > skillFileLimits.maxPathLength) return false;
  if (path.toLowerCase() === "skill.md") return false;
  return path.split("/").every((part) => part !== "." && part !== ".." && part.length <= 100 && SEGMENT.test(part));
}

export function skillFileSize(content: string): number {
  return new TextEncoder().encode(content).length;
}

export function validateSkillFiles(input: unknown): { files: PrivateSkillFile[]; error?: undefined } | { files?: undefined; error: string } {
  if (!Array.isArray(input)) return { error: "Files must be a list." };
  if (input.length > skillFileLimits.maxFiles) return { error: `Use at most ${skillFileLimits.maxFiles} files.` };
  const files: PrivateSkillFile[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const item of input) {
    if (!item || typeof item !== "object") return { error: "Each file needs a path and content." };
    const { path, content } = item as { path?: unknown; content?: unknown };
    if (typeof path !== "string" || !validFilePath(path)) {
      return { error: `Invalid file path: ${typeof path === "string" && path ? path : "missing"}.` };
    }
    if (typeof content !== "string") return { error: `${path} needs text content.` };
    if (content.includes("\0")) return { error: `${path} must be a text file.` };
    const key = path.toLowerCase();
    if (seen.has(key)) return { error: `${path} is listed twice.` };
    const size = skillFileSize(content);
    if (size > skillFileLimits.maxFileBytes) return { error: `${path} is over ${skillFileLimits.maxFileBytes} bytes.` };
    total += size;
    if (total > skillFileLimits.maxTotalBytes) return { error: `Files are over ${skillFileLimits.maxTotalBytes} bytes in total.` };
    seen.add(key);
    files.push({ path, content });
  }
  return { files };
}

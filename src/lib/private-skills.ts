import type { Env } from "@/env";
import { validateSkillFiles, type PrivateSkillFile } from "./skill-files.ts";

const key = (slug: string) => `skills/${slug}/SKILL.md`;
const versionKey = (slug: string, id: string) => `skills/${slug}/versions/${id}.md`;
const filesPrefix = (slug: string) => `skills/${slug}/files/`;
const versionFilesPrefix = (slug: string, id: string) => `skills/${slug}/versions/${id}/files/`;
const markdown = { httpMetadata: { contentType: "text/markdown; charset=utf-8" } };
const textFile = { httpMetadata: { contentType: "text/plain; charset=utf-8" } };

export type PrivateSkillMeta = {
  slug: string;
  name: string;
  description: string;
  tags: string[];
  updatedAt?: number;
  archivedAt?: number;
};

type PrivateSkillRow = {
  slug: string;
  name: string;
  description: string;
  tags: string;
  updated_at: number;
  archived_at: number | null;
};

export type PrivateSkillVersion = {
  id: string;
  slug: string;
  author: string;
  createdAt: number;
};

function unquote(value: string): string {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function parseFrontmatter(slug: string, content: string): PrivateSkillMeta {
  const fields = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] ?? "";
  const name = unquote(fields.match(/^name:\s*(.+)\s*$/m)?.[1] ?? slug);
  const description = unquote(fields.match(/^description:\s*(.+)\s*$/m)?.[1] ?? "");
  const rawTags = (fields.match(/^tags:\s*(.+)\s*$/m)?.[1] ?? "").replace(/^\[/, "").replace(/\]$/, "");
  const tags = rawTags.split(",").map((tag) => unquote(tag).toLowerCase()).filter(Boolean);
  return { slug, name, description, tags };
}

async function listKeys(e: Env, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    const listed = await e.BUCKET.list({ prefix, cursor });
    keys.push(...listed.objects.map((object) => object.key));
    if (!listed.truncated || !listed.cursor) return keys;
    cursor = listed.cursor;
  }
}

async function readFiles(e: Env, prefix: string): Promise<PrivateSkillFile[]> {
  const keys = await listKeys(e, prefix);
  const files = await Promise.all(keys.map(async (objectKey) => {
    const object = await e.BUCKET.get(objectKey);
    return object ? { path: objectKey.slice(prefix.length), content: await object.text() } : null;
  }));
  return files.filter((file): file is PrivateSkillFile => file !== null).sort((a, b) => a.path.localeCompare(b.path));
}

export async function putPrivateSkill(e: Env, slug: string, content: string, author = "", files?: PrivateSkillFile[]): Promise<PrivateSkillMeta> {
  const meta = parseFrontmatter(slug, content);
  const id = crypto.randomUUID();
  let nextFiles: PrivateSkillFile[];
  if (files === undefined) {
    nextFiles = await listPrivateSkillFiles(e, slug);
  } else {
    const checked = validateSkillFiles(files);
    if (checked.error) throw new Error(checked.error);
    nextFiles = checked.files ?? [];
  }
  const prefix = filesPrefix(slug);
  const versionPrefix = versionFilesPrefix(slug, id);
  const existingKeys = await listKeys(e, prefix);
  const nextKeys = new Set(nextFiles.map((file) => `${prefix}${file.path}`));
  const staleKeys = existingKeys.filter((objectKey) => !nextKeys.has(objectKey));
  await Promise.all([
    e.BUCKET.put(key(slug), content, markdown),
    e.BUCKET.put(versionKey(slug, id), content, markdown),
    ...nextFiles.map((file) => e.BUCKET.put(`${prefix}${file.path}`, file.content, textFile)),
    ...nextFiles.map((file) => e.BUCKET.put(`${versionPrefix}${file.path}`, file.content, textFile)),
    ...staleKeys.map((objectKey) => e.BUCKET.delete(objectKey)),
  ]);
  await Promise.all([
    e.DB.prepare(
      "INSERT INTO private_skills (slug, name, description, tags, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description, tags = excluded.tags, updated_at = excluded.updated_at"
    )
      .bind(slug, meta.name, meta.description, meta.tags.join(","), Date.now())
      .run(),
    e.DB.prepare("INSERT INTO private_skill_versions (id, slug, author, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, slug, author, Date.now())
      .run(),
  ]);
  return meta;
}

export function toPrivateSkillMeta(row: PrivateSkillRow): PrivateSkillMeta {
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    tags: row.tags ? row.tags.split(",").filter(Boolean) : [],
    updatedAt: row.updated_at,
    archivedAt: row.archived_at ?? undefined,
  };
}

export async function getPrivateSkill(e: Env, slug: string): Promise<string | null> {
  const object = await e.BUCKET.get(key(slug));
  if (!object) return null;
  return object.text();
}

export async function listPrivateSkillFiles(e: Env, slug: string): Promise<PrivateSkillFile[]> {
  return readFiles(e, filesPrefix(slug));
}

export async function getPrivateSkillMeta(e: Env, slug: string): Promise<PrivateSkillMeta | null> {
  const row = await e.DB.prepare(
    "SELECT slug, name, description, tags, updated_at, archived_at FROM private_skills WHERE slug = ?"
  )
    .bind(slug)
    .first<PrivateSkillRow>();
  return row ? toPrivateSkillMeta(row) : null;
}

export async function archivePrivateSkill(e: Env, slug: string): Promise<void> {
  await e.DB.prepare("UPDATE private_skills SET archived_at = ? WHERE slug = ? AND archived_at IS NULL")
    .bind(Date.now(), slug)
    .run();
}

export async function unarchivePrivateSkill(e: Env, slug: string): Promise<void> {
  await e.DB.prepare("UPDATE private_skills SET archived_at = NULL WHERE slug = ?").bind(slug).run();
}

export async function listVersions(e: Env, slug: string): Promise<PrivateSkillVersion[]> {
  const versions: PrivateSkillVersion[] = [];
  for (let offset = 0; ; offset += 200) {
    const { results } = await e.DB.prepare(
      "SELECT id, slug, author, created_at AS createdAt FROM private_skill_versions WHERE slug = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?"
    )
      .bind(slug, 200, offset)
      .all<PrivateSkillVersion>();
    versions.push(...results);
    if (results.length < 200) break;
  }
  return versions;
}

export async function getVersionContent(e: Env, slug: string, id: string): Promise<string | null> {
  const object = await e.BUCKET.get(versionKey(slug, id));
  return object ? object.text() : null;
}

export async function getVersionFiles(e: Env, slug: string, id: string): Promise<PrivateSkillFile[]> {
  return readFiles(e, versionFilesPrefix(slug, id));
}

export async function deletePrivateSkill(e: Env, slug: string): Promise<void> {
  const keys = await listKeys(e, `skills/${slug}/`);
  for (let index = 0; index < keys.length; index += 1000) {
    await e.BUCKET.delete(keys.slice(index, index + 1000));
  }
  await Promise.all([
    e.DB.prepare("DELETE FROM private_skills WHERE slug = ?").bind(slug).run(),
    e.DB.prepare("DELETE FROM private_skill_versions WHERE slug = ?").bind(slug).run(),
  ]);
}

export async function listPrivateSkills(e: Env, { archived = false }: { archived?: boolean } = {}): Promise<PrivateSkillMeta[]> {
  const skills: PrivateSkillMeta[] = [];
  for (let offset = 0; ; offset += 500) {
    const rows = await e.DB.prepare(
      `SELECT slug, name, description, tags, updated_at, archived_at FROM private_skills WHERE archived_at IS ${archived ? "NOT NULL" : "NULL"} ORDER BY name, slug LIMIT ? OFFSET ?`
    )
      .bind(500, offset)
      .all<PrivateSkillRow>();
    skills.push(...rows.results.map(toPrivateSkillMeta));
    if (rows.results.length < 500) break;
  }
  return skills;
}

import { env } from "@/env";
import { listPrivateSkills, putPrivateSkill } from "@/lib/private-skills";
import { validateSkillFiles, type PrivateSkillFile } from "@/lib/skill-files";
import { authorized, validSlug } from "@/lib/token";

export const dynamic = "force-dynamic";

const maxContentLength = 200_000;

export async function GET(request: Request) {
  if (!authorized(request, env().SKILLS_TOKEN)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const archived = new URL(request.url).searchParams.get("archived") === "1";
  return Response.json({ skills: await listPrivateSkills(env(), { archived }) });
}

export async function POST(request: Request) {
  if (!authorized(request, env().SKILLS_TOKEN)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let body: { slug?: unknown; content?: unknown; files?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const content = typeof body.content === "string" ? body.content : "";
  if (!validSlug(slug)) return Response.json({ error: "Use a lowercase, hyphenated slug." }, { status: 400 });
  if (!content) return Response.json({ error: "Skill content is required." }, { status: 400 });
  if (content.length > maxContentLength) return Response.json({ error: "Skill content must be under 200 KB." }, { status: 413 });

  let files: PrivateSkillFile[] | undefined;
  if (body.files !== undefined) {
    const checked = validateSkillFiles(body.files);
    if (checked.error) return Response.json({ error: checked.error }, { status: 400 });
    files = checked.files;
  }

  const meta = await putPrivateSkill(env(), slug, content, "", files);
  return Response.json({ skill: meta });
}

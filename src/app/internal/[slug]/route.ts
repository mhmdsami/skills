import { env } from "@/env";
import { getPrivateSkill, getPrivateSkillMeta, listPrivateSkillFiles } from "@/lib/private-skills";
import { buildTarGz } from "@/lib/bundle";
import { authorizeSlug } from "@/lib/access-keys";
import { validSlug } from "@/lib/token";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const slug = decodeURIComponent(new URL(request.url).pathname.split("/").filter(Boolean).at(-1) ?? "");
  if (!validSlug(slug)) return new Response("Not found", { status: 404 });

  const keyId = await authorizeSlug(request, slug);
  if (!keyId) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const meta = await getPrivateSkillMeta(env(), slug);
  if (!meta || meta.archivedAt) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const body = await getPrivateSkill(env(), slug);
  if (!body) return new Response("Not found", { status: 404 });

  await writeAudit(`key:${keyId.slice(0, 8)}`, "key.use", slug);

  const files = await listPrivateSkillFiles(env(), slug);
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    "Cache-Control": "no-store",
  };
  if (files.length === 0) {
    return new Response(body, {
      headers: {
        ...headers,
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": 'inline; filename="SKILL.md"',
      },
    });
  }

  const archive = await buildTarGz([{ path: "SKILL.md", content: body }, ...files]);
  return new Response(archive, {
    headers: {
      ...headers,
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${slug}.tar.gz"`,
    },
  });
}

import { publicSkillExtraFiles, publicSkillFiles } from "@/lib/public-skills.generated";
import { buildTarGz } from "@/lib/bundle";
import { validSlug } from "@/lib/token";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  return Object.keys(publicSkillFiles).map((slug) => ({ slug }));
}

export async function GET(request: Request) {
  const slug = new URL(request.url).pathname.split("/").at(-1) ?? "";
  if (!validSlug(slug)) return new Response("Not found", { status: 404 });

  const body = publicSkillFiles[slug];
  if (!body) return new Response("Not found", { status: 404 });

  const cache = { "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=3600, s-maxage=86400" };
  const extraFiles = publicSkillExtraFiles[slug] ?? [];
  if (extraFiles.length === 0) {
    return new Response(body, {
      headers: {
        ...cache,
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": 'inline; filename="SKILL.md"',
      },
    });
  }

  const archive = await buildTarGz([{ path: "SKILL.md", content: body }, ...extraFiles]);
  return new Response(archive, {
    headers: {
      ...cache,
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${slug}.tar.gz"`,
    },
  });
}

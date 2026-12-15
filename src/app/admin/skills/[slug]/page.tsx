import Link from "next/link";
import { env } from "@/env";
import { getPrivateSkill, getPrivateSkillMeta, listPrivateSkillFiles, listVersions } from "@/lib/private-skills";
import { SkillEditor } from "./skill-editor";

export const dynamic = "force-dynamic";

export default async function PrivateSkillPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const isNew = slug === "new";
  const content = isNew ? "" : await getPrivateSkill(env(), slug);
  if (content === null) return <p className="text-[13px] text-muted">Skill not found. <Link href="/admin" className="row-action">Back to skills</Link></p>;
  const [meta, versions, files] = await Promise.all([
    isNew ? null : getPrivateSkillMeta(env(), slug),
    isNew ? [] : listVersions(env(), slug),
    isNew ? [] : listPrivateSkillFiles(env(), slug),
  ]);
  return <SkillEditor key={`${slug}:${versions[0]?.id ?? "new"}`} slug={slug} initialContent={content} initialFiles={files} versions={versions} archived={Boolean(meta?.archivedAt)} />;
}

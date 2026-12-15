"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import type { PrivateSkillVersion } from "@/lib/private-skills";
import { skillFileLimits, skillFileSize, validFilePath, type PrivateSkillFile } from "@/lib/skill-files";
import { MutationForm, SubmitButton } from "@/components/mutation-form";
import { ConfirmAction } from "@/components/confirm-action";
import { DashboardEmpty } from "@/components/dashboard-empty";
import { DashboardRow } from "@/components/dashboard-row";
import { Modal, ModalCancel } from "@/components/modal";
import { SectionHeader } from "@/components/section-header";
import { restorePrivateSkillAction, savePrivateSkillAction, unarchivePrivateSkillAction } from "@/app/admin/actions";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

type FileDraft = { path: string; content: string; existing: boolean };

export function SkillEditor({ slug, initialContent, initialFiles = [], versions, archived = false }: { slug: string; initialContent: string; initialFiles?: PrivateSkillFile[]; versions: PrivateSkillVersion[]; archived?: boolean }) {
  const isNew = slug === "new";
  const [content, setContent] = useState(initialContent);
  const [savedContent, setSavedContent] = useState(initialContent);
  const [files, setFiles] = useState(initialFiles);
  const [savedFiles, setSavedFiles] = useState(initialFiles);
  const [fileOpen, setFileOpen] = useState(false);
  const [draft, setDraft] = useState<FileDraft | null>(null);
  const [fileError, setFileError] = useState("");
  const dirty = content !== savedContent || JSON.stringify(files) !== JSON.stringify(savedFiles);
  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    function beforeNavigate(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.pathname === location.pathname && url.search === location.search) return;
      if (!window.confirm("Discard your unsaved skill changes?")) { event.preventDefault(); event.stopPropagation(); }
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", beforeNavigate, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", beforeNavigate, true);
    };
  }, [dirty]);

  function openNewFile() {
    setDraft({ path: "", content: "", existing: false });
    setFileError("");
    setFileOpen(true);
  }

  function openFile(file: PrivateSkillFile) {
    setDraft({ path: file.path, content: file.content, existing: true });
    setFileError("");
    setFileOpen(true);
  }

  function applyFile() {
    if (!draft) return;
    const path = draft.path.trim();
    if (!validFilePath(path)) {
      setFileError("Use a relative path like scripts/check.mjs, without .. or SKILL.md.");
      return;
    }
    if (files.some((file) => file.path.toLowerCase() === path.toLowerCase() && !(draft.existing && file.path === draft.path))) {
      setFileError("A file with that path already exists.");
      return;
    }
    if (draft.content.includes("\0")) {
      setFileError("Only text files are supported.");
      return;
    }
    const next = draft.existing
      ? files.map((file) => (file.path === draft.path ? { path, content: draft.content } : file))
      : [...files, { path, content: draft.content }];
    if (next.some((file) => skillFileSize(file.content) > skillFileLimits.maxFileBytes)) {
      setFileError(`Each file must be at most ${skillFileLimits.maxFileBytes} bytes.`);
      return;
    }
    if (next.reduce((total, file) => total + skillFileSize(file.content), 0) > skillFileLimits.maxTotalBytes) {
      setFileError(`Files must be at most ${skillFileLimits.maxTotalBytes} bytes in total.`);
      return;
    }
    setFiles(next.sort((a, b) => a.path.localeCompare(b.path)));
    setFileOpen(false);
  }

  function removeFile(path: string) {
    setFiles((current) => current.filter((file) => file.path !== path));
  }

  return <div className="space-y-10">
    <div className="flex items-center justify-between gap-4"><h1 className="text-lg font-medium tracking-tight">{isNew ? "New private skill" : slug}</h1><Link href="/admin" className="row-action"><ArrowLeft className="size-3" /> Back</Link></div>
    {archived && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white/[0.02] px-3 py-2">
      <p className="text-[12px] text-muted">Archived. The private link returns 404 until you restore this skill.</p>
      <ConfirmAction action={unarchivePrivateSkillAction} hidden={{ slug }} title={`Restore ${slug}?`} body="The private link starts working again for keys scoped to this skill." trigger="Restore" pendingLabel="Restoring..." destructive={false} />
    </div>}
    <MutationForm action={savePrivateSkillAction} onSuccess={() => { setSavedContent(content); setSavedFiles(files); }} className="space-y-4">
      {(_state, pending) => <>
        {!isNew && <input type="hidden" name="slug" value={slug} />}
        <input type="hidden" name="files" value={JSON.stringify(files)} />
        <textarea name="content" aria-label="SKILL.md" required value={content} onChange={(event) => setContent(event.target.value)} disabled={pending} spellCheck={false} placeholder={"---\nname: My skill\ndescription: What it does.\ninternal: true\n---\n\n# My skill\n"} className="min-h-[460px] w-full resize-y rounded-lg border border-border bg-[#0e0f0d] p-4 text-[13px] leading-[1.75] text-[#d7d8d2] outline-none transition-colors disabled:opacity-60" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-[11px] text-muted">{pending ? "Saving your changes..." : dirty ? "Unsaved changes" : isNew ? "The frontmatter name determines the URL." : "All changes saved"}</p>
          <SubmitButton pending={pending} pendingLabel="Saving..." disabled={!dirty || !content.trim()}>Save</SubmitButton>
        </div>
      </>}
    </MutationForm>
    <section>
      <SectionHeader
        as="h2"
        title="Files"
        headingClassName="text-sm"
        description="Scripts and other text files bundled with this skill."
        action={<button type="button" onClick={openNewFile} className="button-secondary">Add file</button>}
      />
      <ul className="mt-4 border-t border-border">
        {files.length ? files.map((file) => (
          <DashboardRow key={file.path} title={file.path} description={formatSize(skillFileSize(file.content))}>
            <button type="button" onClick={() => openFile(file)} className="row-action">Edit</button>
            <button type="button" onClick={() => removeFile(file.path)} className="row-action">Remove</button>
          </DashboardRow>
        )) : (
          <DashboardEmpty title="No files yet." description="Add a script or config file to bundle with this skill." />
        )}
      </ul>
    </section>
    {!isNew && versions.length > 0 && <section>
      <SectionHeader
        as="h2"
        title="History"
        headingClassName="text-sm"
        description="Every save is kept. Restoring one writes a new version."
      />
      <ul className="mt-4 border-t border-border">{versions.map((version) => <DashboardRow key={version.id}>
        <time className="flex-1 text-[12px]" dateTime={new Date(version.createdAt).toISOString()}>{new Date(version.createdAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
        <span className="hidden text-[11px] text-muted sm:block">{version.author || "api"}</span>
        <ConfirmAction action={restorePrivateSkillAction} hidden={{ slug, id: version.id }} title="Restore this version?" body={dirty ? "Restoring replaces the current skill and discards your unsaved edits. The saved history is kept." : "Restoring replaces the current skill and keeps the saved history."} trigger="Restore" pendingLabel="Restoring..." />
      </DashboardRow>)}</ul>
      <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-muted"><RotateCcw className="size-3" /> You can restore any saved version.</p>
    </section>}
    <Modal
      wide
      open={fileOpen}
      onOpenChange={setFileOpen}
      onClosed={() => { setDraft(null); setFileError(""); }}
      title={draft?.existing ? "Edit file" : "Add file"}
      description="Files are bundled with the skill archive when it is installed. Apply here, then save the skill."
    >
      {draft && <div className="mt-4 space-y-3">
        <label className="field-label">Path
          <input
            name="filePath"
            data-modal-input={draft.existing ? undefined : true}
            disabled={draft.existing}
            value={draft.path}
            onChange={(event) => setDraft({ ...draft, path: event.target.value })}
            placeholder="scripts/check.mjs"
            spellCheck={false}
            autoComplete="off"
            className="field-input disabled:opacity-60"
          />
        </label>
        <label className="field-label">Content
          <textarea
            name="fileContent"
            data-modal-input={draft.existing ? true : undefined}
            value={draft.content}
            onChange={(event) => setDraft({ ...draft, content: event.target.value })}
            spellCheck={false}
            placeholder="// ..."
            className="mt-2 min-h-[300px] w-full resize-y rounded-lg border border-border bg-[#0e0f0d] p-3 text-[12px] leading-[1.7] text-[#d7d8d2] outline-none transition-colors"
          />
        </label>
        {fileError && <p role="alert" className="notice-enter rounded-md border border-red-400/20 bg-red-400/5 px-3 py-2 text-[12px] leading-5 text-red-300">{fileError}</p>}
        <div className="flex justify-end gap-2">
          <ModalCancel pending={false} />
          <button type="button" onClick={applyFile} className="button-primary">Apply</button>
        </div>
      </div>}
    </Modal>
  </div>;
}

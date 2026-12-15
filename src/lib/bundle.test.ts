import assert from "node:assert/strict";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { buildTar, buildTarGz } from "./bundle.ts";

function parseTar(tar: Uint8Array): { path: string; content: string }[] {
  const decoder = new TextDecoder();
  const entries: { path: string; content: string }[] = [];
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (start: number, length: number) => decoder.decode(header.subarray(start, start + length)).replace(/\0.*$/, "");
    const prefix = field(345, 155);
    const path = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const size = parseInt(field(124, 12).trim() || "0", 8);
    offset += 512;
    entries.push({ path, content: decoder.decode(tar.subarray(offset, offset + size)) });
    offset += Math.ceil(size / 512) * 512;
  }
  return entries;
}

test("buildTar stores nested files and splits long paths with a ustar prefix", () => {
  const longPath = `${"a".repeat(60)}/${"b".repeat(60)}/run.mjs`;
  const files = [
    { path: "SKILL.md", content: "# hi\n" },
    { path: "scripts/groups.mjs", content: "console.log(1)\n" },
    { path: "empty.txt", content: "" },
    { path: longPath, content: "ok" },
  ];
  const tar = buildTar(files);
  assert.equal(tar.length % 512, 0);
  assert.deepEqual(parseTar(tar), files);
});

test("buildTarGz produces a gzip archive that gunzips to the tar", async () => {
  const files = [
    { path: "SKILL.md", content: "---\nname: x\n---\n" },
    { path: "scripts/run.mjs", content: "export {};\n" },
  ];
  const archive = await buildTarGz(files);
  assert.equal(archive[0], 0x1f);
  assert.equal(archive[1], 0x8b);
  assert.deepEqual(parseTar(new Uint8Array(gunzipSync(archive))), files);
});

test("buildTar rejects unsafe paths", () => {
  assert.throws(() => buildTar([{ path: "../evil", content: "x" }]), /Invalid bundle path/);
  assert.throws(() => buildTar([{ path: "/etc/passwd", content: "x" }]), /Invalid bundle path/);
});

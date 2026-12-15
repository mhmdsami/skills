export type BundleFile = { path: string; content: string };

const BLOCK = 512;
const encoder = new TextEncoder();

function writeField(header: Uint8Array, offset: number, length: number, value: string): void {
  header.set(encoder.encode(value).subarray(0, length), offset);
}

function splitPath(path: string): { name: string; prefix: string } {
  if (path.length <= 100) return { name: path, prefix: "" };
  const cut = path.lastIndexOf("/");
  if (cut === -1) throw new Error(`Path is too long for a tar archive: ${path}`);
  const prefix = path.slice(0, cut);
  const name = path.slice(cut + 1);
  if (name.length > 100 || prefix.length > 155) throw new Error(`Path is too long for a tar archive: ${path}`);
  return { name, prefix };
}

function header(path: string, size: number): Uint8Array {
  const block = new Uint8Array(BLOCK);
  const { name, prefix } = splitPath(path);
  writeField(block, 0, 100, name);
  writeField(block, 100, 8, "0000644\0");
  writeField(block, 108, 8, "0000000\0");
  writeField(block, 116, 8, "0000000\0");
  writeField(block, 124, 12, `${size.toString(8).padStart(11, "0")}\0`);
  writeField(block, 136, 12, "00000000000\0");
  block.fill(0x20, 148, 156);
  block[156] = 0x30;
  writeField(block, 257, 6, "ustar\0");
  writeField(block, 263, 2, "00");
  writeField(block, 345, 155, prefix);
  let sum = 0;
  for (const byte of block) sum += byte;
  writeField(block, 148, 8, `${sum.toString(8).padStart(6, "0")}\0 `);
  return block;
}

export function buildTar(files: BundleFile[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (const file of files) {
    if (!file.path || file.path.startsWith("/") || file.path.includes("\\") || file.path.split("/").some((part) => !part || part === "." || part === "..")) {
      throw new Error(`Invalid bundle path: ${file.path}`);
    }
    const data = encoder.encode(file.content);
    const head = header(file.path, data.byteLength);
    const padded = new Uint8Array(Math.ceil(data.byteLength / BLOCK) * BLOCK);
    padded.set(data);
    chunks.push(head, padded);
    length += head.byteLength + padded.byteLength;
  }
  chunks.push(new Uint8Array(BLOCK * 2));
  length += BLOCK * 2;
  const tar = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    tar.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return tar;
}

export async function buildTarGz(files: BundleFile[]): Promise<Uint8Array<ArrayBuffer>> {
  const tar = buildTar(files);
  const buffer = new ArrayBuffer(tar.byteLength);
  new Uint8Array(buffer).set(tar);
  const stream = new Blob([buffer]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

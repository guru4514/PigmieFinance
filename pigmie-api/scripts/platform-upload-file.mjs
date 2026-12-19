import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';

export async function readContainedPlatform(root, name, maxBytes) {
  if (
    !/^platform-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      name ?? '',
    )
  )
    throw new Error('Unsupported platform artifact');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 36)
    throw new Error('Unsupported archive limit');
  const actualRoot = await realpath(root);
  const directory = join(actualRoot, name);
  if (
    (await realpath(directory)) !== directory ||
    !directory.startsWith(actualRoot + sep)
  )
    throw new Error('Artifact directory escapes recovery root');
  const path = join(directory, 'platform.pgbk');
  if ((await realpath(path)) !== path)
    throw new Error('Archive link is unsupported');
  const handle = await open(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 36 || stat.size > maxBytes)
      throw new Error('Unsupported archive size');
    // One extra byte detects concurrent growth without unbounded readFile allocation.
    const buffer = Buffer.alloc(stat.size + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        size,
        buffer.length - size,
        null,
      );
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== stat.size || (await handle.stat()).size !== stat.size)
      throw new Error('Archive changed while reading');
    return { directory, encrypted: buffer.subarray(0, size) };
  } finally {
    await handle.close();
  }
}

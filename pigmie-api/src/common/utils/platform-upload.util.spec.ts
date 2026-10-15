import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { encryptedBackupStream, decryptBackup } from './backup-format.util';
import {
  encodePlatformBundle,
  decodePlatformBundle,
} from './platform-bundle.util';
import {
  preparePlatformUpload,
  uploadPreparedPlatform,
} from './platform-upload.util';

describe('encrypted platform upload admission and bounded outcomes', () => {
  const key = randomBytes(32).toString('hex');
  const project = 'abcdefghijklmnopqrst';
  const objectKey =
    'backups/backup-2026-10-15T00-00-00-000Z-11111111-1111-4111-8111-111111111111.pgbk';
  const database = Buffer.from('PGDMP synthetic database');
  const image = Buffer.from('private synthetic bytes');
  const bundle = () =>
    encodePlatformBundle({
      projectRef: project,
      capturedAt: '2026-10-15T00:00:00.000Z',
      database,
      objects: [{ bucket: 'private', name: 'fixture.png', bytes: image }],
      bucketSettings: [
        {
          id: 'private',
          public: false,
          fileSizeLimit: null,
          allowedMimeTypes: null,
        },
      ],
      extensions: [],
    });
  async function seal(plain = bundle()) {
    const chunks: Buffer[] = [];
    for await (const bytes of Readable.from([plain]).pipe(
      encryptedBackupStream(key),
    ))
      chunks.push(bytes as Buffer);
    return Buffer.concat(chunks);
  }

  it('sends only exact encrypted bytes including the database and private objects', async () => {
    const encrypted = await seal();
    const prepared = preparePlatformUpload(encrypted, key, project);
    encrypted.fill(0);
    const send = jest.fn(
      (archive: typeof prepared, sentKey: string, signal: AbortSignal) => {
        expect(sentKey).toBe(objectKey);
        expect(signal.aborted).toBe(false);
        expect(archive.ciphertext.subarray(0, 8).toString()).toBe('PGMBK002');
        const recovered = decodePlatformBundle(
          decryptBackup(archive.ciphertext, key),
        );
        expect(recovered.database).toEqual(database);
        expect(recovered.objects[0].bytes).toEqual(image);
        return Promise.resolve();
      },
    );
    expect(await uploadPreparedPlatform(prepared, objectKey, send)).toBe(
      'acknowledged',
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(prepared.capturedAt).toBe('2026-10-15T00:00:00.000Z');
    expect(
      JSON.stringify({ ...prepared, ciphertext: undefined }),
    ).not.toContain('fixture.png');
  });

  it('rejects wrong project, wrong key, corruption and truncation before any request', async () => {
    const encrypted = await seal();
    for (const [bytes, suppliedKey, suppliedProject] of [
      [encrypted, key, 'tsrqponmlkjihgfedcba'],
      [encrypted, randomBytes(32).toString('hex'), project],
      [encrypted.subarray(0, -1), key, project],
      [Buffer.from(encrypted).fill(0, 22, 23), key, project],
    ] as const)
      expect(() =>
        preparePlatformUpload(bytes, suppliedKey, suppliedProject),
      ).toThrow();
  });

  it('rejects database-only archives and authenticated malformed platform contents', async () => {
    for (const plain of [
      Buffer.from('PGDMP database only'),
      Buffer.from('PGMPLT01 invalid'),
    ])
      expect(() => preparePlatformUpload(plain, key, project)).toThrow();
    const encryptedDatabase = await seal(Buffer.from('PGDMP database only'));
    expect(() =>
      preparePlatformUpload(encryptedDatabase, key, project),
    ).toThrow();
    const corruptBundle = bundle();
    corruptBundle[corruptBundle.length - 1] ^= 1;
    const encryptedCorrupt = await seal(corruptBundle);
    expect(() =>
      preparePlatformUpload(encryptedCorrupt, key, project),
    ).toThrow();
  });

  it('rejects changed prepared buffers, paths and invalid deadlines before sending', async () => {
    const prepared = preparePlatformUpload(await seal(), key, project);
    const send = jest.fn(() => Promise.resolve());
    for (const timeout of [0, NaN, 120001])
      await expect(
        uploadPreparedPlatform(prepared, objectKey, send, timeout),
      ).rejects.toThrow();
    await expect(
      uploadPreparedPlatform(prepared, '../file', send),
    ).rejects.toThrow();
    prepared.ciphertext[22] ^= 1;
    await expect(
      uploadPreparedPlatform(prepared, objectKey, send),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it('preserves ambiguous transport failure without retry or deletion and suppresses diagnostics', async () => {
    const prepared = preparePlatformUpload(await seal(), key, project);
    const send = jest.fn(() =>
      Promise.reject(new Error('private provider response')),
    );
    expect(await uploadPreparedPlatform(prepared, objectKey, send)).toBe(
      'requires-review',
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(decryptBackup(prepared.ciphertext, key)).toEqual(bundle());
  });

  it('bounds ignored cancellation and safely observes a late rejection', async () => {
    const prepared = preparePlatformUpload(await seal(), key, project);
    let signal: AbortSignal | undefined;
    let rejectLate: ((reason: Error) => void) | undefined;
    const send = jest.fn((_archive, _key, observed: AbortSignal) => {
      signal = observed;
      return new Promise<void>((_resolve, reject) => {
        rejectLate = reject;
      });
    });
    expect(await uploadPreparedPlatform(prepared, objectKey, send, 10)).toBe(
      'requires-review',
    );
    expect(signal?.aborted).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    rejectLate?.(new Error('late provider response'));
    await new Promise<void>((resolve) => setImmediate(resolve));
  });
});

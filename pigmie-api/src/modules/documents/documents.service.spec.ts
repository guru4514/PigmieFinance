jest.mock('../../common/utils/jwks-verifier.util', () => ({
  verifySupabaseToken: jest.fn(),
}));
import { DocumentsService } from './documents.service';
import { DocumentsController } from './documents.controller';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DocumentRelatedTypeEnum } from './dto/document.dto';
import { AUDIT_ACTION_KEY } from '../../common/decorators/audit-action.decorator';

const createSignedUploadUrl = jest.fn();
const createSignedUrl = jest.fn();
const info = jest.fn();
const remove = jest.fn();
const getBucket = jest.fn();
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    storage: {
      getBucket,
      from: () => ({ createSignedUploadUrl, createSignedUrl, info, remove }),
    },
  }),
}));
const entityId = '00000000-0000-4000-8000-000000000001';
const docId = '00000000-0000-4000-8000-000000000002';
const dto = {
  relatedEntityType: DocumentRelatedTypeEnum.customer,
  relatedEntityId: entityId,
  documentType: 'synthetic',
  fileName: 'Synthetic ID.pdf',
};
const path = `org/customer/${entityId}/synthetic-file.pdf`;
function harness() {
  getBucket
    .mockReset()
    .mockResolvedValue({ data: { public: false }, error: null });
  createSignedUploadUrl.mockReset().mockResolvedValue({
    data: {
      signedUrl: 'https://example.test/synthetic',
      token: 'synthetic-placeholder',
    },
    error: null,
  });
  createSignedUrl.mockReset().mockResolvedValue({
    data: { signedUrl: 'https://example.test/synthetic' },
    error: null,
  });
  info.mockReset().mockResolvedValue({
    data: { size: 2048, contentType: 'application/pdf' },
    error: null,
  });
  remove.mockReset().mockResolvedValue({ data: [], error: null });
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    staff: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ role: 'agent', branchId: 'branch' }),
    },
    customer: { findFirst: jest.fn().mockResolvedValue({ id: entityId }) },
    loan: { findFirst: jest.fn().mockResolvedValue({ id: entityId }) },
    collection: { findFirst: jest.fn().mockResolvedValue({ id: entityId }) },
    document: {
      findFirst: jest
        .fn()
        .mockImplementation((args: Prisma.DocumentFindFirstArgs) =>
          args.where?.filePath
            ? null
            : {
                id: docId,
                organizationId: 'org',
                relatedEntityType: 'customer',
                relatedEntityId: entityId,
                filePath: path,
                fileSizeBytes: 2048n,
              },
        ),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({
        id: docId,
        fileSizeBytes: 2048n,
      }),
      delete: jest.fn().mockResolvedValue({
        id: docId,
        relatedEntityId: entityId,
        filePath: path,
        fileSizeBytes: 2048n,
      }),
    },
  };
  const tenant = {
    run: (
      _org: string,
      callback: (client: Prisma.TransactionClient) => Promise<unknown>,
    ) => callback(tx as unknown as Prisma.TransactionClient),
  };
  return {
    service: new DocumentsService(
      tenant as unknown as TenantPrismaService,
      { get: () => 'synthetic' } as unknown as ConfigService,
    ),
    tx,
  };
}
describe('Document record authorization and paths', () => {
  it.each([
    { size: 2048, contentType: 'text/html' },
    { size: 10 * 1024 * 1024 + 1, contentType: 'application/pdf' },
  ])(
    'does not register unsupported or oversized KYC metadata %j',
    async (metadata) => {
      const { service, tx } = harness();
      info.mockResolvedValue({ data: metadata, error: null });
      await expect(
        service.registerDocument('org', 'agent', { ...dto, filePath: path }),
      ).rejects.toThrow(BadRequestException);
      expect(tx.document.create).not.toHaveBeenCalled();
    },
  );
  it('refuses customer KYC grants when its bucket is public', async () => {
    const { service } = harness();
    getBucket.mockResolvedValue({ data: { public: true }, error: null });
    await expect(service.getUploadUrl('org', 'agent', dto)).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(getBucket).toHaveBeenCalledWith('kyc-documents');
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });
  it.each([
    DocumentRelatedTypeEnum.customer,
    DocumentRelatedTypeEnum.loan,
    DocumentRelatedTypeEnum.collection,
  ])('denies upload signing for inaccessible %s records', async (type) => {
    const { service, tx } = harness();
    tx[type].findFirst.mockResolvedValue(null);
    await expect(
      service.getUploadUrl('org', 'agent', { ...dto, relatedEntityType: type }),
    ).rejects.toThrow(NotFoundException);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });
  it('retains agent assignment/collector and current manager branch predicates', async () => {
    const { service, tx } = harness();
    await service.findByEntity('org', 'customer', entityId, 'agent');
    expect(tx.customer.findFirst).toHaveBeenCalledWith({
      where: { id: entityId, organizationId: 'org', assignedAgentId: 'agent' },
      select: { id: true },
    });
    tx.staff.findFirst.mockResolvedValue({
      role: 'branch_manager',
      branchId: 'current',
    });
    await service.getSignedDownloadUrl('org', docId, 'manager');
    expect(tx.customer.findFirst).toHaveBeenCalledWith({
      where: { id: entityId, organizationId: 'org', branchId: 'current' },
      select: { id: true },
    });
  });
  it('denies inactive actors and branchless managers before provider access', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue(null);
    await expect(
      service.getSignedDownloadUrl('org', docId, 'agent'),
    ).rejects.toThrow(ForbiddenException);
    tx.staff.findFirst.mockResolvedValue({
      role: 'branch_manager',
      branchId: null,
    });
    await expect(
      service.findByEntity('org', 'customer', entityId, 'manager'),
    ).rejects.toThrow(ForbiddenException);
    expect(createSignedUrl).not.toHaveBeenCalled();
  });
  it('does not permit accountant uploads or agent deletion', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      role: 'accountant',
      branchId: null,
    });
    await expect(
      service.getUploadUrl('org', 'accountant', dto),
    ).rejects.toThrow(ForbiddenException);
    tx.staff.findFirst.mockResolvedValue({ role: 'agent', branchId: 'branch' });
    await expect(service.delete('org', docId, 'agent')).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.document.delete).not.toHaveBeenCalled();
  });
  it.each(['../escape.pdf', 'nested/file.pdf', 'encoded%2fpath.pdf'])(
    'rejects unsafe filename %s',
    async (fileName) => {
      const { service } = harness();
      await expect(
        service.getUploadUrl('org', 'agent', { ...dto, fileName }),
      ).rejects.toThrow(BadRequestException);
      expect(createSignedUploadUrl).not.toHaveBeenCalled();
    },
  );
  it('preserves ordinary filenames with spaces while issuing unique paths', async () => {
    const { service } = harness();
    const grant = await service.getUploadUrl('org', 'agent', dto);
    expect(grant.path).toMatch(
      new RegExp(`^org/customer/${entityId}/[a-f0-9-]+-Synthetic ID\\.pdf$`),
    );
  });
  it('rejects foreign or traversing storage paths before registration or signing', async () => {
    const { service, tx } = harness();
    await expect(
      service.registerDocument('org', 'agent', {
        ...dto,
        filePath: `foreign/customer/${entityId}/file.pdf`,
      }),
    ).rejects.toThrow(BadRequestException);
    tx.document.findFirst.mockResolvedValue({
      relatedEntityType: 'customer',
      relatedEntityId: entityId,
      filePath: `org/customer/${entityId}/../file.pdf`,
    });
    await expect(
      service.getSignedDownloadUrl('org', docId, 'agent'),
    ).rejects.toThrow(BadRequestException);
    expect(createSignedUrl).not.toHaveBeenCalled();
    expect(tx.document.create).not.toHaveBeenCalled();
  });
  it('requires storage object verification and derives stored metadata from it', async () => {
    const { service, tx } = harness();
    await service.registerDocument('org', 'agent', {
      ...dto,
      filePath: path,
      fileSizeBytes: 1,
      mimeType: 'forged',
    });
    expect(tx.document.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org',
        relatedEntityType: 'customer',
        relatedEntityId: entityId,
        documentType: dto.documentType,
        filePath: path,
        mimeType: 'application/pdf',
        fileSizeBytes: 2048n,
        uploadedById: 'agent',
      },
    });
    tx.document.create.mockClear();
    info.mockResolvedValue({ error: {}, data: null });
    await expect(
      service.registerDocument('org', 'agent', { ...dto, filePath: path }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(tx.document.create).not.toHaveBeenCalled();
  });
  it('rejects public collection buckets before issuing an upload grant', async () => {
    const { service } = harness();
    getBucket.mockResolvedValue({ data: { public: true }, error: null });
    await expect(
      service.getUploadUrl('org', 'agent', {
        ...dto,
        relatedEntityType: DocumentRelatedTypeEnum.collection,
        fileName: 'photo.png',
      }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });
  it('makes an owned registration retry idempotent without creating another document', async () => {
    const { service, tx } = harness();
    const existing = {
      id: docId,
      organizationId: 'org',
      relatedEntityType: 'customer',
      relatedEntityId: entityId,
      filePath: path,
      fileSizeBytes: 2048n,
      uploadedById: 'agent',
      documentType: dto.documentType,
    };
    tx.document.findFirst.mockResolvedValue(existing);
    const result = await service.registerDocument('org', 'agent', {
      ...dto,
      filePath: path,
    });
    expect(result).toEqual({
      ...existing,
      fileSizeBytes: 2048,
    });
    expect(() => JSON.stringify(result)).not.toThrow();
    expect(tx.document.create).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });
  it('rejects unsupported collection evidence using provider metadata', async () => {
    const { service, tx } = harness();
    await expect(
      service.registerDocument('org', 'agent', {
        ...dto,
        relatedEntityType: DocumentRelatedTypeEnum.collection,
        filePath: `org/collection/${entityId}/photo.png`,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.document.create).not.toHaveBeenCalled();
  });
  it('hides provider diagnostics on signing failures', async () => {
    const { service } = harness();
    createSignedUrl.mockRejectedValue(
      new Error('Synthetic private provider diagnostic'),
    );
    await expect(
      service.getSignedDownloadUrl('org', docId, 'agent'),
    ).rejects.toThrow('Unable to authorize document download');
  });
  it('rejects unknown entity types and malformed identifiers', async () => {
    const { service } = harness();
    await expect(
      service.findByEntity('org', 'unknown', entityId, 'agent'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.findByEntity('org', 'customer', 'forged', 'agent'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.getSignedDownloadUrl('org', 'not-a-uuid', 'agent'),
    ).rejects.toThrow(BadRequestException);
    await expect(service.delete('org', 'not-a-uuid', 'agent')).rejects.toThrow(
      BadRequestException,
    );
  });
  it('serializes BigInt fileSizeBytes to safe numbers across read, write, and delete paths', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      role: 'org_admin',
      branchId: null,
    });
    const registered = await service.registerDocument('org', 'agent', {
      ...dto,
      filePath: path,
    });
    expect(registered.fileSizeBytes).toBe(2048);
    expect(() => JSON.stringify(registered)).not.toThrow();

    tx.document.findMany.mockResolvedValue([
      {
        id: docId,
        filePath: path,
        fileSizeBytes: 4096n,
      },
    ]);
    const listed = await service.findByEntity(
      'org',
      'customer',
      entityId,
      'agent',
    );
    expect(listed[0].fileSizeBytes).toBe(4096);
    expect(() => JSON.stringify(listed)).not.toThrow();

    const download = await service.getSignedDownloadUrl('org', docId, 'agent');
    expect(download.document.fileSizeBytes).toBe(2048);
    expect(() => JSON.stringify(download)).not.toThrow();

    const deleted = await service.delete('org', docId, 'agent');
    expect(deleted.fileSizeBytes).toBe(2048);
    expect(() => JSON.stringify(deleted)).not.toThrow();
    expect(remove).toHaveBeenCalledWith([path]);
  });
  it('completes delete cleanly even if orphaned storage cleanup fails and exposes delete audit metadata', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      role: 'branch_manager',
      branchId: 'branch',
    });
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      remove.mockRejectedValueOnce(new Error('Storage temporary error'));
      const deleted = await service.delete('org', docId, 'manager');
      expect(deleted.id).toBe(docId);
      expect(deleted.fileSizeBytes).toBe(2048);
    } finally {
      warnSpy.mockRestore();
    }
    const descriptor = Object.getOwnPropertyDescriptor(
      DocumentsController.prototype,
      'deleteDocument',
    );
    expect(
      Reflect.getMetadata(AUDIT_ACTION_KEY, descriptor?.value as object),
    ).toBe('document.delete');
  });
  it('maps P2002 filePath unique constraint collision to ConflictException', async () => {
    const { service, tx } = harness();
    tx.document.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.registerDocument('org', 'agent', { ...dto, filePath: path }),
    ).rejects.toThrow(ConflictException);
  });
  it('passes explicit maxWait and timeout for provider-backed document transactions', async () => {
    const run = jest.fn(
      (
        _org: string,
        callback: (client: Prisma.TransactionClient) => Promise<unknown>,
        options?: unknown,
      ) => {
        void options;
        return callback(harness().tx as unknown as Prisma.TransactionClient);
      },
    );
    const service = new DocumentsService(
      { run } as unknown as TenantPrismaService,
      { get: () => 'synthetic' } as unknown as ConfigService,
    );
    await service.getUploadUrl('org', 'agent', dto);
    await service.registerDocument('org', 'agent', { ...dto, filePath: path });
    await service.getSignedDownloadUrl('org', docId, 'agent');
    expect(run).toHaveBeenCalledTimes(3);
    for (const call of run.mock.calls) {
      expect(call[2]).toEqual({ maxWait: 10000, timeout: 30000 });
    }
  });
});

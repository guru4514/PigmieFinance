jest.mock('../../common/utils/jwks-verifier.util', () => ({
  verifySupabaseToken: jest.fn(),
}));
import { inflateSync } from 'node:zlib';
import { Prisma } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { ParseUUIDPipe } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { CollectionsController } from './collections.controller';
import { CollectionsService } from './collections.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';

function text(buffer: Buffer) {
  return [
    ...buffer
      .toString('latin1')
      .matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g),
  ]
    .flatMap((match) => {
      try {
        const content = inflateSync(Buffer.from(match[1], 'latin1')).toString(
          'latin1',
        );
        return [...content.matchAll(/<([0-9a-f]+)>/gi)].map((value) =>
          Buffer.from(value[1], 'hex').toString('latin1'),
        );
      } catch {
        return [];
      }
    })
    .join('');
}
describe('Exported receipt evidence', () => {
  it.each(['recorded', 'reversed'])(
    'renders a valid %s PDF with exact references, amount and date',
    async (status) => {
      const row = {
        id: 'original-payment-reference',
        loanId: 'original-loan-reference',
        receiptNumber: 'original-server-number',
        status,
        collectionDate: new Date('2026-10-14T00:00:00Z'),
        collectedAt: new Date('2026-10-14T07:00:00Z'),
        collectionMethod: 'cash',
        amount: new Prisma.Decimal('100.05'),
        customer: { fullName: 'Synthetic borrower' },
        collectedBy: { fullName: 'Synthetic agent' },
      };
      const findFirst = jest.fn().mockResolvedValue(row);
      const tenant = {
        run: (_org: string, action: (tx: unknown) => Promise<unknown>) =>
          action({ collection: { findFirst } }),
      };
      const service = new CollectionsService(
        tenant as unknown as TenantPrismaService,
        {} as PrismaService,
        {} as EmailService,
      );
      const buffer = await service.generateReceipt('organization', row.id);
      expect((await PDFDocument.load(buffer)).getPageCount()).toBe(1);
      const evidence = text(buffer);
      for (const value of [
        row.id,
        row.loanId,
        row.receiptNumber,
        '2026-10-14',
        '100.05',
        status,
      ])
        expect(evidence).toContain(value);
      expect(evidence.includes('not proof of an active payment')).toBe(
        status === 'reversed',
      );
      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: row.id, organizationId: 'organization' },
        }),
      );
    },
  );

  it('allows accountant role and enforces ParseUUIDPipe on receipt route params', () => {
    const receiptHandler = Object.getOwnPropertyDescriptor(
      CollectionsController.prototype,
      'getReceipt',
    )?.value as object;
    const roles = Reflect.getMetadata(ROLES_KEY, receiptHandler) as string[];
    expect(roles).toEqual([
      'agent',
      'branch_manager',
      'org_admin',
      'accountant',
    ]);

    const args = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      CollectionsController,
      'getReceipt',
    ) as Record<string, { pipes?: unknown[] }>;
    const allPipes = Object.values(args).flatMap((entry) => entry.pipes ?? []);
    expect(allPipes.some((pipe) => pipe instanceof ParseUUIDPipe)).toBe(true);
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  defaultContactMapping,
  mapContactRows,
  parseContactCsv,
} from '../../customers/lib/contact-import';

vi.mock('../../../shared/lib/api-client', () => ({
  apiClient: { get: vi.fn() },
}));

import {
  buildReportExportRequest,
  DATA_EXPORT_TARGETS,
  resolveReportTabExportTarget,
} from '../hooks/use-reports';

describe('customers export CSV round-trip & report export targets', () => {
  it('parses the 10-column exported customers CSV and auto-maps all 6 contact fields without financial-header errors', () => {
    const exportedCsv = [
      'id,customerCode,fullName,phone,email,address,branchId,assignedAgentId,kycStatus,isActive',
      '"00000000-0000-4000-8000-000000000001","C-001","Asha Devi","09876543210","asha@example.test","12 Main Rd, Ward 4","00000000-0000-4000-8000-000000000010","00000000-0000-4000-8000-000000000020","verified","true"',
      '"00000000-0000-4000-8000-000000000002","C-002","Ramesh Kumar","09123456789","","","","","not_submitted","true"',
    ].join('\n');

    const parsed = parseContactCsv(exportedCsv);
    expect(parsed.headers).toEqual([
      'id',
      'customerCode',
      'fullName',
      'phone',
      'email',
      'address',
      'branchId',
      'assignedAgentId',
      'kycStatus',
      'isActive',
    ]);

    const mapping = defaultContactMapping(parsed.headers);
    expect(mapping).toEqual([
      '',
      '',
      'fullName',
      'phone',
      'email',
      'address',
      'branchId',
      'assignedAgentId',
      '',
      '',
    ]);

    const mappedRows = mapContactRows(parsed, mapping, true);
    expect(mappedRows).toEqual([
      {
        row: 2,
        values: {
          fullName: 'Asha Devi',
          phone: '09876543210',
          email: 'asha@example.test',
          address: '12 Main Rd, Ward 4',
          branchId: '00000000-0000-4000-8000-000000000010',
          assignedAgentId: '00000000-0000-4000-8000-000000000020',
        },
      },
      {
        row: 3,
        values: {
          fullName: 'Ramesh Kumar',
          phone: '09123456789',
          email: '',
          address: '',
          branchId: '',
          assignedAgentId: '',
        },
      },
    ]);
  });

  it('maps the reports collections tab to efficiency while keeping raw collections CSV export separate', () => {
    expect(resolveReportTabExportTarget('par')).toBe('par');
    expect(resolveReportTabExportTarget('collections')).toBe('efficiency');
    expect(resolveReportTabExportTarget('agents')).toBe('agents');

    expect(buildReportExportRequest('efficiency')).toEqual({
      url: '/reports/export?type=efficiency&format=csv',
      filename: expect.stringMatching(/^efficiency-export-\d{4}-\d{2}-\d{2}\.csv$/),
    });
    expect(buildReportExportRequest('collections')).toEqual({
      url: '/reports/export?type=collections&format=csv',
      filename: expect.stringMatching(/^collections-export-\d{4}-\d{2}-\d{2}\.csv$/),
    });
    expect(DATA_EXPORT_TARGETS.map((item) => item.target)).toEqual([
      'customers',
      'loans',
      'collections',
      'schedule',
    ]);
  });
});

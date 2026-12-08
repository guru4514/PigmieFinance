import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import hi from './hi.json';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...flattenKeys(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      files.push(readFileSync(fullPath, 'utf8'));
    }
  }
  return files;
}

describe('locale translations parity', () => {
  it('keeps identical key structure between English and Hindi locales', () => {
    const enKeys = flattenKeys(en).sort();
    const hiKeys = flattenKeys(hi).sort();
    expect(hiKeys).toEqual(enKeys);
  });

  it('includes loans.collectionsHistory and avoids duplicate + prefix in hi.loans.newLoan', () => {
    expect(en.loans.collectionsHistory).toBe('Collection History');
    expect(hi.loans.collectionsHistory).toBeTruthy();
    expect(hi.loans.newLoan.startsWith('+')).toBe(false);
  });

  it('keeps every literal t(...) and nav translationKey referenced across src present in both locales', () => {
    const enKeySet = new Set(flattenKeys(en));
    const hiKeySet = new Set(flattenKeys(hi));
    const sources = collectSourceFiles(join(import.meta.dirname, '../..'));
    const referenced = new Set<string>();

    for (const content of sources) {
      for (const match of content.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)) {
        referenced.add(match[1]);
      }
      for (const match of content.matchAll(/translationKey:\s*['"]([a-zA-Z0-9_.]+)['"]/g)) {
        referenced.add(match[1]);
      }
    }

    const missingInEn = [...referenced].filter((key) => !enKeySet.has(key));
    const missingInHi = [...referenced].filter((key) => !hiKeySet.has(key));
    expect(missingInEn).toEqual([]);
    expect(missingInHi).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { fieldKeyify, makeMonogram, slugify, validateStepLocal } from './validation';
import { DEFAULT_CONFIG } from '../data/presets';
import { DICT } from '../i18n';
import type { SapForgeConfig } from '../types';

function cloneConfig(): SapForgeConfig {
  return structuredClone(DEFAULT_CONFIG);
}

describe('slugify', () => {
  it('transliterates Turkish characters and normalizes spaces and punctuation', () => {
    expect(slugify('Çağrı İnşaat & Dış Tic. A.Ş.')).toBe('cagri-insaat-dis-tic-a-s');
    expect(slugify('GÜNEŞ ÖĞÜTME ŞİRKETİ')).toBe('gunes-ogutme-sirketi');
    expect(slugify('  İstanbul   Çelik  ')).toBe('istanbul-celik');
  });

  it('caps slug length at 40 characters and falls back when empty', () => {
    const longName = 'A'.repeat(60);
    expect(slugify(longName).length).toBe(40);
    expect(slugify('!!!   ---')).toBe('sirket-erp');
  });

  it('formats fieldKeyify and makeMonogram cleanly', () => {
    expect(fieldKeyify('Depo Raf Kodu')).toBe('depo_raf_kodu');
    expect(fieldKeyify('123 Lot No')).toBe('_lot_no');
    expect(makeMonogram('Anadolu Makina Sanayi A.Ş.')).toBe('AM');
    expect(makeMonogram('Tek')).toBe('TE');
    expect(makeMonogram('   ')).toBe('SF');
  });
});

describe('validateStepLocal', () => {
  it('passes valid default config across steps 1 to 4 (TR and EN)', () => {
    const cfg = cloneConfig();
    for (const step of [1, 2, 3, 4]) {
      expect(validateStepLocal(step, cfg, DICT.tr)).toEqual([]);
      expect(validateStepLocal(step, cfg, DICT.en)).toEqual([]);
    }
  });

  it('validates step 1 company fields and VAT range', () => {
    const cfg = cloneConfig();
    cfg.company.name = 'A';
    cfg.company.slug = ' ';
    cfg.company.companyCode = '';
    cfg.deployment.appTitle = '';
    cfg.localization.vatRate = 120;

    const trErrors = validateStepLocal(1, cfg, DICT.tr);
    expect(trErrors).toHaveLength(5);
    expect(trErrors).toContain(DICT.tr.validation.companyName);
    expect(trErrors).toContain(DICT.tr.validation.vatRate);

    const enErrors = validateStepLocal(1, cfg, DICT.en);
    expect(enErrors).toHaveLength(5);
    expect(enErrors).toContain(DICT.en.validation.companyName);
    expect(enErrors).toContain(DICT.en.validation.vatRate);
  });

  it('validates step 2 requires at least one module', () => {
    const cfg = cloneConfig();
    cfg.modules = [];
    expect(validateStepLocal(2, cfg, DICT.tr)).toEqual([DICT.tr.validation.modulesEmpty]);
    expect(validateStepLocal(2, cfg, DICT.en)).toEqual([DICT.en.validation.modulesEmpty]);
  });

  it('validates step 3 admin and additional users', () => {
    const emptyUsers = cloneConfig();
    emptyUsers.users = [];
    expect(validateStepLocal(3, emptyUsers, DICT.tr)).toEqual([DICT.tr.validation.adminRequired]);

    const invalidUsers = cloneConfig();
    invalidUsers.users = [
      {
        name: '',
        email: 'not-an-email',
        password: '123',
        role: 'ADMIN',
        department: 'IT',
      },
      {
        name: '',
        email: 'bad',
        password: 'ab',
        role: 'MM_USER',
        department: 'Ops',
      },
    ];

    const trErrors = validateStepLocal(3, invalidUsers, DICT.tr);
    expect(trErrors).toHaveLength(6);
    expect(trErrors).toContain(DICT.tr.validation.adminName);
    expect(trErrors).toContain(DICT.tr.validation.userEmail(2));

    const enErrors = validateStepLocal(3, invalidUsers, DICT.en);
    expect(enErrors).toHaveLength(6);
    expect(enErrors).toContain(DICT.en.validation.adminEmail);
    expect(enErrors).toContain(DICT.en.validation.userPw(2));
  });

  it('validates step 4 port boundaries', () => {
    const cfg = cloneConfig();
    cfg.deployment.port = 80;
    expect(validateStepLocal(4, cfg, DICT.tr)).toEqual([DICT.tr.validation.portRange]);

    cfg.deployment.port = 70000;
    expect(validateStepLocal(4, cfg, DICT.en)).toEqual([DICT.en.validation.portRange]);

    cfg.deployment.port = 4000.5;
    expect(validateStepLocal(4, cfg, DICT.en)).toEqual([DICT.en.validation.portRange]);

    cfg.deployment.port = 1024;
    expect(validateStepLocal(4, cfg, DICT.en)).toEqual([]);
  });
});

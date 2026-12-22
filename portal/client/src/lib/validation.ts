import type { SapForgeConfig } from '../types';
import type { UiDictionary } from '../i18n';

const TR_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

export function slugify(input: string): string {
  const replaced = input
    .split('')
    .map((ch) => TR_CHAR_MAP[ch] ?? ch)
    .join('')
    .toLowerCase();
  return (
    replaced
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'sirket-erp'
  );
}

export function fieldKeyify(input: string): string {
  return slugify(input)
    .replace(/-/g, '_')
    .replace(/^[0-9]+/, '')
    .slice(0, 32);
}

export function makeMonogram(name: string): string {
  const ignore = new Set(['a.ş.', 'a.s.', 'ltd.', 'şti.', 'sti.', 'tic.', 've', 'inc.', 'llc']);
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !ignore.has(w.toLowerCase()));
  if (words.length === 0) return 'SF';
  if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return (words[0][0] + words[1][0]).toLocaleUpperCase('tr-TR');
}

export function validateStepLocal(
  step: number,
  config: SapForgeConfig,
  t: Pick<UiDictionary, 'validation'>
): string[] {
  const errs: string[] = [];
  if (step === 1) {
    if (!config.company.name.trim() || config.company.name.trim().length < 2) {
      errs.push(t.validation.companyName);
    }
    if (!config.company.slug.trim()) errs.push(t.validation.slug);
    if (!config.company.companyCode.trim()) errs.push(t.validation.companyCode);
    if (!config.deployment.appTitle.trim()) errs.push(t.validation.appTitle);
    if (config.localization.vatRate < 0 || config.localization.vatRate > 100) {
      errs.push(t.validation.vatRate);
    }
  } else if (step === 2) {
    if (config.modules.length === 0) errs.push(t.validation.modulesEmpty);
  } else if (step === 3) {
    const admin = config.users[0];
    if (!admin) {
      errs.push(t.validation.adminRequired);
    } else {
      if (!admin.name.trim()) errs.push(t.validation.adminName);
      if (!admin.email.includes('@')) errs.push(t.validation.adminEmail);
      if (!admin.password || admin.password.length < 6) errs.push(t.validation.adminPw);
    }
    config.users.slice(1).forEach((u, i) => {
      if (!u.name.trim()) errs.push(t.validation.userName(i + 2));
      if (!u.email.includes('@')) errs.push(t.validation.userEmail(i + 2));
      if (!u.password || u.password.length < 6) errs.push(t.validation.userPw(i + 2));
    });
  } else if (step === 4) {
    if (
      !Number.isInteger(config.deployment.port) ||
      config.deployment.port < 1024 ||
      config.deployment.port > 65535
    ) {
      errs.push(t.validation.portRange);
    }
  }
  return errs;
}

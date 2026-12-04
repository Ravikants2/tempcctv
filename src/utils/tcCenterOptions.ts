export const TC_TYPE_OPTIONS = ['Data', 'iDZ', 'TiDZ', 'LISP', 'LTL'] as const;
export const CCTV_SETUP_TYPE_OPTIONS = ['Center set up', 'Temp. Set up'] as const;

export type TCTypeOption = typeof TC_TYPE_OPTIONS[number];
export type CCTVSetupTypeOption = typeof CCTV_SETUP_TYPE_OPTIONS[number];

export function canonicalizeOption<T extends string>(
  value: string | null | undefined,
  options: readonly T[]
): T | undefined {
  const normalized = typeof value === 'string' ? value.trim().toLocaleLowerCase() : '';
  if ((options as readonly string[]).includes('Center set up') || (options as readonly string[]).includes('Temp. Set up')) {
    if (normalized === 'venue' || normalized === 'center setup' || normalized === 'center set up') {
      return 'Center set up' as T;
    }
    if (normalized === 'vendor' || normalized === 'temp setup' || normalized === 'temp. setup' || normalized === 'temp. set up') {
      return 'Temp. Set up' as T;
    }
  }
  return options.find(option => option.toLocaleLowerCase() === normalized);
}

export function normalizeLegacyTCType(value: string | null | undefined): TCTypeOption {
  return canonicalizeOption(value, TC_TYPE_OPTIONS) || 'Data';
}

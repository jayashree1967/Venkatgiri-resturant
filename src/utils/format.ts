import { Language } from '../i18n/translations';

export function formatINR(amount: number | string): string {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatIndianDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatIndianTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function isOpenNowIST(openingTime = '07:00', closingTime = '23:00'): boolean {
  try {
    const now = new Date();
    const istStr = now.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
    const [curH, curM] = istStr.split(':').map(Number);
    const [openH, openM] = openingTime.split(':').map(Number);
    const [closeH, closeM] = closingTime.split(':').map(Number);
    const curMins = curH * 60 + curM;
    const openMins = openH * 60 + openM;
    const closeMins = closeH * 60 + closeM;
    return curMins >= openMins && curMins <= closeMins;
  } catch {
    return true;
  }
}

export function formatTime12h(hhmm = '07:00'): string {
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m || 0).padStart(2, '0')} ${period}`;
}

export function getLocalizedText(
  lang: Language,
  en: string,
  kn?: string,
  hi?: string
): string {
  if (lang === 'kn' && kn) return kn;
  if (lang === 'hi' && hi) return hi;
  return en;
}

export function elapsedMinutes(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}

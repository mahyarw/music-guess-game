const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function faNum(value: number | string): string {
  return String(value)
    .replace(/\d/g, (d) => FA_DIGITS[Number(d)])
    .replace(/\./g, '٫');
}

export function faInt(n: number): string {
  return faNum(Math.round(n).toLocaleString('en-US')).replace(/,/g, '٬');
}

export function faSec(sec: number): string {
  const s = Number(sec.toFixed(2)).toString();
  return `${faNum(s)} ثانیه`;
}

export function faShortSec(sec: number): string {
  const s = Number(sec.toFixed(2)).toString();
  return `${faNum(s)}ث`;
}
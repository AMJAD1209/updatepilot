export function semverCompare(left, right) {
  const a = String(left ?? "").split(/[.+_-]/).map((v) => Number.parseInt(v, 10) || 0);
  const b = String(right ?? "").split(/[.+_-]/).map((v) => Number.parseInt(v, 10) || 0);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const av = a[i] ?? 0, bv = b[i] ?? 0;
    if (av !== bv) return av < bv ? -1 : 1;
  }
  return 0;
}

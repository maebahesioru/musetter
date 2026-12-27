export const parseDbDate = (s?: string | null) =>
  s ? new Date(s.endsWith("Z") ? s : s.replace(" ", "T") + "Z") : new Date();
export const toDbFormat = (d: Date) => d.toISOString().replace("T", " ").replace("Z", "");
export const parseClientDateTime = (raw: string) => {
  const s = raw.trim(),
    iso = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(s)
      ? s.replace(" ", "T") + "+09:00"
      : s,
    d = new Date(iso);
  const [, minute, second = ":00", sign, h, m] =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?(?:\.\d+)?(?:Z|([+-])(\d{2}):?(\d{2}))$/.exec(iso) ??
    [];
  return Number.isNaN(+d) ||
    (minute &&
      new Date(+d + (sign ? +(sign + 1) * (Number(h) * 60 + Number(m)) * 60000 : 0))
        .toISOString()
        .slice(0, 19) !==
        minute + second)
    ? null
    : d;
};

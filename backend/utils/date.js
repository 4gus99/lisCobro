function formatFechaHoraAR(value) {
  if (!value) return null;

  // Acepta:
  // - "2026-01-16 12:42:10"
  // - ISO string
  // - Date
  const d = (value instanceof Date)
    ? value
    : new Date(String(value).replace(' ', 'T'));

  if (isNaN(d.getTime())) return null;

  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');

  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

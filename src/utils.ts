export const fmtN = (n: string | number) => n.toString().replace('.', ',');
export const fmtDate = (d: string) => {
  if (!d) return '';
  const [year, month, day] = d.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const formatted = date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

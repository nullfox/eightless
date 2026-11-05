// Shared look for the Sleep page's Recharts charts: quiet mono axes and a dark tooltip.

export const AXIS_STYLE = {
  stroke: 'var(--muted-foreground)',
  tickLine: false,
  axisLine: false,
  fontSize: 11,
  fontFamily: 'var(--font-mono)',
} as const;

export const GRID_STROKE = 'var(--border)';

export const TOOLTIP_STYLE = {
  background: 'var(--popover)',
  border: 'none',
  borderRadius: 12,
  color: 'var(--popover-foreground)',
} as const;

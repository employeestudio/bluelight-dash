import React from 'react';

// Branded time-series line chart: true date x-axis, no per-point dots, direct end-of-line labels (no legend),
// dashed segments across gaps in the data, and value callouts for single-series charts.
type Series = { label: string; color: string; points: [string, number][] };
type Chart = { title: string; kind: 'single' | 'multi'; callouts?: string[]; series: Series[] };

const INK = '#333';
const MUTED = '#666';
const GRID = '#E1EAEB';
const GAP_DAYS = 100; // a bigger jump than this between snapshots is drawn dashed
const t = (d: string) => new Date(d + 'T00:00:00Z').getTime();
const DAY = 86400000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (d: string) => `${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

function niceStep(max: number) {
  const raw = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

/** push labels apart vertically so they never overlap */
function spread(ys: number[], gap: number, lo: number, hi: number) {
  const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b]);
  const out = [...ys];
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    out[i] = Math.max(out[i], k === 0 ? lo : out[order[k - 1]] + gap);
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    out[i] = Math.min(out[i], k === order.length - 1 ? hi : out[order[k + 1]] - gap);
  }
  return out;
}

export default function TimeSeriesChart({ config, width = 852 }: { config: Chart; width?: number }) {
  const multi = config.kind === 'multi';
  const height = multi ? 300 : 220;
  const pad = { top: 44, right: multi ? 150 : 56, bottom: 34, left: 44 };
  const iw = width - pad.left - pad.right;
  const ih = height - pad.top - pad.bottom;

  const all = config.series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => t(p[0])));
  const t1 = Math.max(...all.map((p) => t(p[0])));
  const max = Math.max(...all.map((p) => p[1]), 1);
  const step = niceStep(max);
  const yMax = Math.ceil(max / step) * step;
  const X = (d: string) => pad.left + ((t(d) - t0) / (t1 - t0)) * iw;
  const Y = (v: number) => pad.top + ih - (v / yMax) * ih;

  const yTicks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const y0 = new Date(t0).getUTCFullYear();
  const y1 = new Date(t1).getUTCFullYear();
  const xTicks: number[] = [];
  for (let y = Math.ceil(y0 / 2) * 2; y <= y1; y += 2) if (t(`${y}-01-01`) >= t0 - 31 * DAY) xTicks.push(y);

  // direct labels at the line ends (multi)
  const ends = config.series.map((s) => s.points[s.points.length - 1]);
  const labelYs = multi ? spread(ends.map((p) => Y(p[1])), 13, pad.top, pad.top + ih) : [];

  return (
    <div className="bg-white" style={{ borderRadius: '4px', border: '1px solid #E1EAEB', padding: '12px 16px' }}>
      <svg width={width} height={height} style={{ fontFamily: 'Work Sans, sans-serif', display: 'block' }}>
        <text x={pad.left} y={22} fontSize="12" fontWeight="600" fill={INK}>{config.title}</text>

        {yTicks.map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={pad.left + iw} y1={Y(v)} y2={Y(v)} stroke={GRID} strokeWidth="1" strokeDasharray={v === 0 ? undefined : '2 3'} />
            <text x={pad.left - 8} y={Y(v)} textAnchor="end" dominantBaseline="central" fontSize="10" fill={MUTED}>{v}</text>
          </g>
        ))}
        {xTicks.map((y) => (
          <text key={y} x={X(`${y}-01-01`)} y={pad.top + ih + 18} textAnchor="middle" fontSize="10" fill={MUTED}>{y}</text>
        ))}

        {config.series.map((s) => {
          const segs: { d: string; dashed: boolean }[] = [];
          const dots: [number, number][] = [];
          for (let i = 1; i < s.points.length; i++) {
            const a = s.points[i - 1], b = s.points[i];
            const dashed = (t(b[0]) - t(a[0])) / DAY > GAP_DAYS;
            segs.push({ d: `M${X(a[0])},${Y(a[1])} L${X(b[0])},${Y(b[1])}`, dashed });
            if (dashed) dots.push([X(a[0]), Y(a[1])], [X(b[0]), Y(b[1])]); // mark the real snapshots on either side of a gap
          }
          const solid = segs.filter((g) => !g.dashed).map((g) => g.d).join(' ');
          const dashed = segs.filter((g) => g.dashed).map((g) => g.d).join(' ');
          return (
            <g key={s.label}>
              {dashed && <path d={dashed} fill="none" stroke={s.color} strokeWidth="1.6" strokeDasharray="3 3" opacity="0.7" />}
              {solid && <path d={solid} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />}
              {dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill={s.color} />)}
            </g>
          );
        })}

        {/* single series: value callouts */}
        {!multi && config.series[0] && (() => {
          const s = config.series[0];
          const vals = new Map(s.points);
          const minV = Math.min(...s.points.map((p) => p[1]));
          return (config.callouts || []).map((d) => {
            const v = vals.get(d);
            if (v === undefined) return null;
            const x = X(d), y = Y(v);
            const isLast = d === s.points[s.points.length - 1][0];
            const isFirst = d === s.points[0][0];
            const below = v === minV;
            const anchor = isLast ? 'start' : isFirst ? 'start' : 'middle';
            const tx = isLast ? x + 9 : isFirst ? x - 3 : x;
            const ty = isLast ? y - 2 : below ? y + 22 : y - 18;
            return (
              <g key={d}>
                <circle cx={x} cy={y} r="4" fill="#fff" stroke={s.color} strokeWidth="2" />
                <text x={tx} y={ty} textAnchor={anchor} fontSize="12" fontWeight="700" fill={INK}>{v}</text>
              </g>
            );
          });
        })()}

        {/* multi series: direct end labels */}
        {multi && config.series.map((s, i) => {
          const end = ends[i];
          const ly = labelYs[i];
          return (
            <g key={s.label}>
              <line x1={X(end[0]) + 3} y1={Y(end[1])} x2={pad.left + iw + 10} y2={ly} stroke={s.color} strokeWidth="1" opacity="0.6" />
              <circle cx={pad.left + iw + 16} cy={ly} r="4" fill={s.color} />
              <text x={pad.left + iw + 25} y={ly} dominantBaseline="central" fontSize="10.5" fill={INK}>
                <tspan fontWeight="600">{s.label}</tspan><tspan fill={MUTED} dx="5">{end[1]}</tspan>
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

type StatRowProps = {
  label: string;
  value: number;
  baseline?: number;
};

export function StatRow({ label, value, baseline = 0 }: StatRowProps) {
  const delta = value - baseline;
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-slate-800/80 py-1.5 text-sm">
      <span className="text-slate-300">{label}</span>
      <span className="flex items-center gap-2 font-mono">
        <span className="text-slate-50">{value}</span>
        {delta !== 0 && <span className={delta > 0 ? 'text-emerald-300' : 'text-rose-300'}>{delta > 0 ? `+${delta}` : delta}</span>}
      </span>
    </div>
  );
}

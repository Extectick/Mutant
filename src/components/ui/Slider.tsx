type SliderProps = {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
};

export function Slider({ label, value, min = 0, max = 2, step = 0.05, onChange }: SliderProps) {
  return (
    <label className="grid gap-2">
      <span className="flex items-center justify-between text-xs text-slate-300">
        {label}
        <span className="font-mono text-cyan-200">{value.toFixed(2)}</span>
      </span>
      <input
        className="h-2 w-full cursor-pointer accent-cyan-300"
        min={min}
        max={max}
        step={step}
        type="range"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

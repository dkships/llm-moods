import FilterChip from "@/components/FilterChip";

interface ChipSwitchProps<Value extends string> {
  /** Says what the chips change, for screen readers. */
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}

/** A few chips where exactly one is on. */
const ChipSwitch = <Value extends string>({ label, options, value, onChange }: ChipSwitchProps<Value>) => (
  <div role="group" aria-label={label} className="flex gap-2">
    {options.map((option) => (
      <FilterChip key={option.value} pressed={option.value === value} onClick={() => onChange(option.value)}>
        {option.label}
      </FilterChip>
    ))}
  </div>
);

export default ChipSwitch;

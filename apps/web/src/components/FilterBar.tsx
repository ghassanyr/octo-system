export type StreamFilter =
  | 'all'
  | 'open'
  | 'doing'
  | 'blocked'
  | 'done'
  | 'notes'
  | 'links';

const filters: { value: StreamFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'doing', label: 'Doing' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
  { value: 'notes', label: 'Notes' },
  { value: 'links', label: 'Links' },
];

interface FilterBarProps {
  value: StreamFilter;
  onChange: (filter: StreamFilter) => void;
  counts?: Partial<Record<StreamFilter, number>>;
}

export function FilterBar({ value, onChange, counts }: FilterBarProps) {
  return (
    <div className="filter-bar" role="group" aria-label="Filter entries">
      {filters.map(({ value: option, label }) => (
        <button
          key={option}
          type="button"
          className={`filter-chip${value === option ? ' selected' : ''}`}
          onClick={() => onChange(option)}
          aria-pressed={value === option}
        >
          {label}
          {counts?.[option] !== undefined && <span>{counts[option]}</span>}
        </button>
      ))}
    </div>
  );
}

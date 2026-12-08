import {
  Children,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function parseOptions(children: ReactNode): ParsedOption[] {
  const result: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (
      !isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)
    ) {
      return;
    }
    if (child.type === 'option') {
      const label = extractText(child.props.children).trim();
      const val =
        child.props.value !== undefined && child.props.value !== null
          ? String(child.props.value)
          : label;
      result.push({
        value: val,
        label,
        disabled: Boolean(child.props.disabled),
      });
    } else if (child.props.children) {
      result.push(...parseOptions(child.props.children));
    }
  });
  return result;
}

/**
 * Dropdown kustom non-native pengganti `<select>` bawaan browser.
 * Kompatibel drop-in dengan props `<Select>` + `<option>` yang sudah ada di seluruh aplikasi,
 * dilengkapi popover bergaya modern, indikator centang, navigasi keyboard, dan pencarian cepat
 * otomatis untuk daftar panjang (> 8 opsi).
 */
export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled = false,
  id,
  name,
  required,
  'aria-label': ariaLabel,
}: SelectProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<{
    openUpward: boolean;
    alignRight: boolean;
    listMaxHeight: number;
  }>({
    openUpward: false,
    alignRight: false,
    listMaxHeight: 208,
  });
  const [internalVal, setInternalVal] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : '',
  );

  const options = useMemo(() => parseOptions(children), [children]);
  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value ?? '') : internalVal;

  const selectedOption = options.find((opt) => opt.value === currentValue) ?? options[0];
  const showSearch = options.length > 8;

  const filteredOptions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [options, search]);

  useEffect(() => {
    if (!open) return;
    if (showSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
      }
    };

    const updatePosition = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const safeMargin = 20;
      const spaceBelow = window.innerHeight - rect.bottom - safeMargin;
      const spaceAbove = rect.top - safeMargin;
      const openUpward = spaceBelow < 170 && spaceAbove > spaceBelow;
      const availableVertical = openUpward ? spaceAbove : spaceBelow;
      const searchBarHeight = showSearch ? 44 : 0;
      const listMaxHeight = Math.max(
        96,
        Math.min(208, Math.floor(availableVertical - searchBarHeight - 12)),
      );
      const estimatedWidth = Math.min(Math.max(rect.width, 220), 260);
      const alignRight = rect.left + estimatedWidth > window.innerWidth - safeMargin;
      setLayout({ openUpward, alignRight, listMaxHeight });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, showSearch]);

  const handleSelect = (nextValue: string) => {
    if (!isControlled) {
      setInternalVal(nextValue);
    }
    if (onChange) {
      const syntheticEvent = {
        target: { value: nextValue, name: name ?? '' },
        currentTarget: { value: nextValue, name: name ?? '' },
      } as ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    setSearch('');
  };

  return (
    <div ref={containerRef} className={cn('relative inline-block w-full', className)}>
      {name ? <input type="hidden" name={name} value={currentValue} required={required} /> : null}

      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1 text-left text-xs text-foreground shadow-xs transition-colors hover:border-ring/60 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-ring ring-2 ring-ring/30',
        )}
      >
        <span className="truncate">{selectedOption?.label ?? 'Pilih...'}</span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150',
            open && 'rotate-180 text-primary',
          )}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          className={cn(
            'absolute z-50 w-full min-w-[200px] max-w-[min(260px,calc(100vw-32px))] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-xl',
            layout.openUpward
              ? 'dms-animate-popover-up bottom-[calc(100%+4px)] origin-bottom'
              : 'dms-animate-popover top-[calc(100%+4px)] origin-top',
            layout.alignRight ? 'right-0' : 'left-0',
          )}
        >
          {showSearch ? (
            <div className="border-b border-border p-1.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari opsi..."
                  className="h-7 w-full rounded-md border border-input bg-background pl-7 pr-2 text-xs text-foreground placeholder:text-[11px] placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>
          ) : null}

          <div
            className="dms-scroll-smooth divide-y divide-border/50 overflow-y-auto p-1 pr-1.5"
            style={{ maxHeight: `${layout.listMaxHeight}px` }}
          >
            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-muted-foreground">
                Tidak ada opsi yang cocok.
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    title={opt.label}
                    onClick={() => handleSelect(opt.value)}
                    className={cn(
                      'flex w-full items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-primary/15 font-medium text-primary'
                        : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground',
                      opt.disabled && 'cursor-not-allowed opacity-40',
                    )}
                  >
                    <span className="line-clamp-2 min-w-0 flex-1 whitespace-normal break-words leading-snug">
                      {opt.label}
                    </span>
                    {isSelected ? (
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

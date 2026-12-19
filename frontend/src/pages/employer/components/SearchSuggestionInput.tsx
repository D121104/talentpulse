import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export interface SearchSuggestionOption {
  value: string;
  label?: string;
  hint?: string;
}

interface SearchSuggestionInputProps {
  type?: 'text' | 'number';
  value: string;
  onChangeValue: (nextValue: string) => void;
  suggestions: SearchSuggestionOption[];
  placeholder?: string;
  disabled?: boolean;
  multiComma?: boolean;
  min?: number;
  max?: number;
  step?: number | 'any';
  maxLength?: number;
  ariaDescribedBy?: string;
  leftIcon?: ReactNode;
  className?: string;
}

export function SearchSuggestionInput({
  type = 'text',
  value,
  onChangeValue,
  suggestions,
  placeholder,
  disabled = false,
  multiComma = false,
  min,
  max,
  step,
  maxLength,
  ariaDescribedBy,
  leftIcon,
  className = '',
}: SearchSuggestionInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  useEffect(() => {
    if (disabled && isOpen) {
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  }, [disabled, isOpen]);

  const filteredSuggestions = useMemo(() => {
    if (!suggestions.length) return [];
    const raw = value.trim();
    if (!raw) return suggestions;

    if (multiComma) {
      const parts = value.split(',');
      const lastToken = (parts[parts.length - 1] || '').trim().toLowerCase();
      const alreadyPicked = new Set(
        parts
          .slice(0, -1)
          .map((p) => p.trim().toLowerCase())
          .filter(Boolean),
      );
      const available = suggestions.filter(
        (opt) => !alreadyPicked.has(opt.value.toLowerCase()),
      );
      if (!lastToken) return available;
      const matches = available.filter(
        (opt) =>
          opt.value.toLowerCase().includes(lastToken) ||
          (opt.label && opt.label.toLowerCase().includes(lastToken)),
      );
      return matches.length > 0 ? matches : available;
    }

    const lower = raw.toLowerCase();
    const matches = suggestions.filter(
      (opt) =>
        opt.value.toLowerCase().includes(lower) ||
        (opt.label && opt.label.toLowerCase().includes(lower)),
    );
    // If user typed an exact match or nothing matches, still offer all suggestions when focused
    if (
      matches.length === 0 ||
      (matches.length === 1 && matches[0].value.toLowerCase() === lower)
    ) {
      return suggestions;
    }
    return matches;
  }, [suggestions, value, multiComma]);

  const handleSelect = (option: SearchSuggestionOption) => {
    if (multiComma) {
      const parts = value.split(',');
      const prefix = parts
        .slice(0, -1)
        .map((p) => p.trim())
        .filter(Boolean);
      const next = [...prefix, option.value].join(', ');
      onChangeValue(next);
    } else {
      onChangeValue(option.value);
    }
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  return (
    <div ref={containerRef} className="relative">
      {leftIcon && (
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
          {leftIcon}
        </span>
      )}
      <input
        type={type}
        value={value}
        min={min}
        max={max}
        step={step}
        maxLength={maxLength}
        disabled={disabled}
        aria-describedby={ariaDescribedBy}
        aria-expanded={!disabled && isOpen}
        aria-autocomplete="list"
        placeholder={placeholder}
        onFocus={() => {
          if (!disabled) {
            setIsOpen(true);
            setHighlightedIndex(-1);
          }
        }}
        onChange={(e) => {
          onChangeValue(e.target.value);
          if (!disabled) {
            setIsOpen(true);
            setHighlightedIndex(-1);
          }
        }}
        onKeyDown={(e) => {
          if (!isOpen || !filteredSuggestions.length) return;
          if (e.key === 'Escape' || e.key === 'Tab') {
            setIsOpen(false);
            setHighlightedIndex(-1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightedIndex((prev) =>
              prev < filteredSuggestions.length - 1 ? prev + 1 : 0,
            );
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightedIndex((prev) =>
              prev > 0 ? prev - 1 : filteredSuggestions.length - 1,
            );
          } else if (e.key === 'Enter' && highlightedIndex >= 0) {
            e.preventDefault();
            handleSelect(filteredSuggestions[highlightedIndex]);
          }
        }}
        className={`w-full rounded-2xl border border-slate-200 bg-slate-50/70 ${
          leftIcon ? 'pl-10' : 'pl-3.5'
        } pr-8 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-white dark:placeholder:text-slate-500 dark:focus:bg-slate-800 dark:focus:border-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      />
      {!disabled && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Hiện danh sách gợi ý"
          onMouseDown={(e) => {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}

      {!disabled && isOpen && filteredSuggestions.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-800 dark:shadow-black/40"
        >
          {filteredSuggestions.map((option, idx) => {
            const isHighlighted = idx === highlightedIndex;
            const isSelected =
              !multiComma &&
              value.trim().toLowerCase() === option.value.toLowerCase();
            return (
              <button
                key={`${option.value}_${idx}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(option);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition cursor-pointer ${
                  isHighlighted || isSelected
                    ? 'bg-primary/10 text-primary font-bold dark:bg-primary/20 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700/70'
                }`}
              >
                <span className="truncate font-medium">
                  {option.label || option.value}
                </span>
                {option.hint && (
                  <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-400">
                    {option.hint}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

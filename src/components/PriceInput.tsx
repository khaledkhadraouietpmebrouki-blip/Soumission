import {Check} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {formatMontant, parseFrenchAmount} from '../utils/bidCalculations';

interface PriceInputProps {
  value: number | undefined;
  isLowest: boolean;
  ariaLabel: string;
  onChange: (amount: number) => void;
  onEnterNext?: () => void;
  inputRef?: (el: HTMLInputElement | null) => void;
  compact?: boolean;
}

export const PriceInput: React.FC<PriceInputProps> = ({
  value,
  isLowest,
  ariaLabel,
  onChange,
  onEnterNext,
  inputRef,
  compact = false,
}) => {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState('');

  useEffect(() => {
    if (!focused) {
      setRawText(value && value > 0 ? String(value).replace('.', ',') : '');
    }
  }, [value, focused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    const clean = value && value > 0 ? String(value).replace('.', ',') : '';
    setRawText(clean);
    window.setTimeout(() => {
      e.target.select();
    }, 0);
  };

  const handleBlur = () => {
    setFocused(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setRawText(next);
    onChange(parseFrenchAmount(next));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onEnterNext) {
      e.preventDefault();
      onEnterNext();
    }
  };

  const displayValue = focused
    ? rawText
    : value && value > 0
      ? formatMontant(value)
      : '';

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl transition-colors ${
        compact ? 'px-2 py-1.5 min-h-[44px]' : 'px-3 py-2 min-h-[48px]'
      } ${
        isLowest
          ? 'border-2 border-[#16A34A] bg-[#ECFDF5]'
          : focused
            ? 'border-2 border-[#0F4C3A] bg-white'
            : 'border border-[#D4D9D4] bg-white'
      }`}
    >
      {isLowest && (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D] shrink-0">
          <Check className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Moins-disant</span>
        </span>
      )}
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        enterKeyHint="next"
        placeholder="0,00"
        value={displayValue}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        aria-label={ariaLabel}
        className={`w-full bg-transparent text-right font-mono-num focus:outline-none ${
          compact ? 'text-sm' : 'text-base'
        } ${
          isLowest
            ? 'font-bold text-[#14532D] placeholder:text-[#16A34A]/50'
            : 'font-semibold text-[#181C1A] placeholder:text-[#9CA3AF]'
        }`}
      />
    </div>
  );
};

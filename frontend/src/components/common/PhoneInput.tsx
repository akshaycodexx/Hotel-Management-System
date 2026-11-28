// src/components/common/PhoneInput.tsx
import { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Search, CheckCircle2, AlertCircle } from "lucide-react";
import {
  COUNTRY_PHONE_RULES,
  DEFAULT_COUNTRY,
  parsePhoneValue,
  formatPhoneForStorage,
  type CountryPhoneRule,
} from "../../utils/contactValidation";

interface PhoneInputProps {
  value: string;
  onChange: (formattedValue: string) => void;
  required?: boolean;
  disabled?: boolean;
  error?: string | null;
  className?: string;
}

export default function PhoneInput({
  value,
  onChange,
  required = false,
  disabled = false,
  error,
  className = "",
}: PhoneInputProps) {
  const parsed = useMemo(() => parsePhoneValue(value), [value]);
  const [selectedCountry, setSelectedCountry] = useState<CountryPhoneRule>(
    () => parsed.country || DEFAULT_COUNTRY
  );
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [touched, setTouched] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync country when external value switches to a different dial code (e.g. opening another tenant)
  useEffect(() => {
    if (value && value.trim().startsWith("+")) {
      const next = parsePhoneValue(value);
      if (next.country.dialCode !== selectedCountry.dialCode) {
        setSelectedCountry(next.country);
      }
    }
  }, [value, selectedCountry.dialCode]);

  // Close popover on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [dropdownOpen]);

  const nationalDigits = parsed.nationalNumber;
  const digitLen = nationalDigits.length;

  const isExact = selectedCountry.minDigits === selectedCountry.maxDigits;
  const isValidLength =
    digitLen >= selectedCountry.minDigits &&
    digitLen <= selectedCountry.maxDigits;
  const hasTooManyDigits = digitLen > selectedCountry.maxDigits;

  const liveError = useMemo(() => {
    if (error) return error;
    if (hasTooManyDigits) {
      return `${selectedCountry.name} (${selectedCountry.dialCode}) allows max ${selectedCountry.maxDigits} digits (currently ${digitLen}).`;
    }
    if (!touched && digitLen === 0) return null;
    if (digitLen === 0) {
      return required ? "Phone number is required." : null;
    }
    if (!isValidLength) {
      return isExact
        ? `${selectedCountry.name} (${selectedCountry.dialCode}) requires exactly ${selectedCountry.maxDigits} digits.`
        : `${selectedCountry.name} (${selectedCountry.dialCode}) requires ${selectedCountry.minDigits} to ${selectedCountry.maxDigits} digits.`;
    }
    return null;
  }, [
    error,
    hasTooManyDigits,
    touched,
    digitLen,
    required,
    isValidLength,
    isExact,
    selectedCountry,
  ]);

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return COUNTRY_PHONE_RULES;
    return COUNTRY_PHONE_RULES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.dialCode.includes(q)
    );
  }, [countrySearch]);

  const handleDigitsChange = (rawInput: string) => {
    setTouched(true);
    const digitsOnly = rawInput.replace(/\D/g, "").slice(0, selectedCountry.maxDigits);
    onChange(formatPhoneForStorage(selectedCountry, digitsOnly));
  };

  const handleSelectCountry = (country: CountryPhoneRule) => {
    setSelectedCountry(country);
    setDropdownOpen(false);
    setCountrySearch("");
    const trimmedDigits = nationalDigits.slice(0, country.maxDigits);
    onChange(formatPhoneForStorage(country, trimmedDigits));
  };

  const sizeLabel = isExact
    ? `${selectedCountry.maxDigits} digits`
    : `${selectedCountry.minDigits}-${selectedCountry.maxDigits} digits`;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        className={`flex items-stretch rounded-xl border bg-slate-950 transition-colors ${
          liveError
            ? "border-rose-500/70 focus-within:border-rose-500"
            : digitLen > 0 && isValidLength
            ? "border-emerald-500/50 focus-within:border-emerald-500"
            : "border-slate-700 focus-within:border-indigo-500"
        }`}
      >
        {/* Country Code Selector Button */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setDropdownOpen((o) => !o)}
          className="flex items-center gap-1 px-2.5 py-2 bg-slate-800/80 hover:bg-slate-800 border-r border-slate-700 rounded-l-xl text-xs font-mono font-semibold text-slate-200 shrink-0 transition-colors disabled:opacity-50"
          title={`${selectedCountry.name} (${selectedCountry.dialCode}, ${sizeLabel})`}
        >
          <span className="text-[10px] font-sans font-bold text-indigo-400">
            {selectedCountry.iso}
          </span>
          <span>{selectedCountry.dialCode}</span>
          <ChevronDown className="w-3 h-3 text-slate-400" />
        </button>

        {/* Numeric Phone Input */}
        <input
          type="tel"
          inputMode="numeric"
          required={required}
          disabled={disabled}
          value={nationalDigits}
          maxLength={selectedCountry.maxDigits}
          onChange={(e) => handleDigitsChange(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder={selectedCountry.placeholder}
          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none rounded-r-xl"
        />

        {/* Status Icon */}
        {digitLen > 0 && (
          <div className="flex items-center pr-2.5 shrink-0">
            {isValidLength ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
            )}
          </div>
        )}
      </div>

      {/* Live Digit Counter & Validation Hint */}
      <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
        {liveError ? (
          <span className="text-rose-400 font-medium">{liveError}</span>
        ) : (
          <span className="text-slate-500">
            {selectedCountry.name} ({sizeLabel})
          </span>
        )}
        <span
          className={`font-mono font-semibold shrink-0 ${
            digitLen === 0
              ? "text-slate-500"
              : isValidLength
              ? "text-emerald-400"
              : "text-rose-400"
          }`}
        >
          {digitLen}/{selectedCountry.maxDigits}
        </span>
      </div>

      {/* Searchable Country Picker Dropdown */}
      {dropdownOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-72 max-w-[90vw] z-50 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-700/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search country or +code..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No matching country
              </div>
            ) : (
              filteredCountries.map((c) => {
                const isSelected = c.iso === selectedCountry.iso;
                const digitRange =
                  c.minDigits === c.maxDigits
                    ? `${c.maxDigits}d`
                    : `${c.minDigits}-${c.maxDigits}d`;
                return (
                  <button
                    key={c.iso}
                    type="button"
                    onClick={() => handleSelectCountry(c)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? "bg-indigo-600/20 text-indigo-300 font-semibold"
                        : "text-slate-200 hover:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-indigo-400 border border-slate-700 shrink-0">
                        {c.iso}
                      </span>
                      <span className="truncate">{c.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] text-slate-400">
                        {digitRange}
                      </span>
                      <span className="font-mono font-semibold text-slate-300 w-11 text-right">
                        {c.dialCode}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

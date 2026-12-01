'use client';

import React, { useState, useEffect, useRef, useId } from 'react';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { Search, X, Loader2, Tag, Building2, ArrowRight, Pill } from 'lucide-react';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { getPrimaryMedicineImage, handleMedicineImageError } from '@/lib/medicineImages';

export type SearchBarVariant = 'navbar' | 'navbar-mobile' | 'hero' | 'catalog';

interface MedicineSearchBarProps {
  variant?: SearchBarVariant;
  value?: string;
  onChangeValue?: (nextValue: string) => void;
  onSubmitSearch?: (query: string) => void;
  placeholder?: string;
  className?: string;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q || !text) return <>{text}</>;
  const words = Array.from(new Set(q.split(/\s+/).filter((w) => w.length >= 2)));
  if (words.length === 0) return <>{text}</>;

  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) =>
        regex.test(part) ? (
          <mark key={i} className="bg-brand-100/80 text-brand-900 rounded px-0.5 font-extrabold">
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

/**
 * Accessible type-ahead Medicine Search Bar supporting product names, brands,
 * generic/API compositions, categories, dosage, and pack details.
 */
export default function MedicineSearchBar({
  variant = 'navbar',
  value,
  onChangeValue,
  onSubmitSearch,
  placeholder = 'Search medicines, brands, compositions (e.g. Erlonat, Natco)...',
  className = '',
}: MedicineSearchBarProps) {
  const router = useRouter();
  const inputId = useId();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState('');
  const query = isControlled ? value : internalValue;

  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [matchedBrands, setMatchedBrands] = useState<any[]>([]);
  const [matchedCategories, setMatchedCategories] = useState<any[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [liveStatus, setLiveStatus] = useState('');

  const setQueryValue = (next: string) => {
    if (!isControlled) setInternalValue(next);
    if (onChangeValue) onChangeValue(next);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 1) {
      setSuggestions([]);
      setMatchedBrands([]);
      setMatchedCategories([]);
      setTotalMatches(0);
      setIsOpen(false);
      setActiveIndex(-1);
      setLoading(false);
      setLiveStatus('');
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.get(
          `/medicines?search=${encodeURIComponent(trimmed)}&limit=6&suggestions=true&sortBy=relevance`,
          { signal: controller.signal }
        );
        if (res.data?.success) {
          const items = res.data.data || [];
          const count = res.data.pagination?.totalItems ?? items.length;
          setSuggestions(items);
          setMatchedBrands(res.data.suggestions?.brands || []);
          setMatchedCategories(res.data.suggestions?.categories || []);
          setTotalMatches(count);
          setActiveIndex(-1);
          setIsOpen(true);
          setLiveStatus(
            count > 0
              ? `${count} matching medicine${count === 1 ? '' : 's'} found.`
              : `No products matched ${trimmed}.`
          );
        }
      } catch (err) {
        if (!axios.isCancel(err)) {
          console.error('Search suggestions error:', err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const executeSearch = (customQuery?: string) => {
    const q = (customQuery ?? query).trim();
    if (!q) return;
    setIsOpen(false);
    setActiveIndex(-1);
    if (onSubmitSearch) {
      onSubmitSearch(q);
    } else {
      router.push(`/medicines?search=${encodeURIComponent(q)}`);
    }
  };

  const selectMedicine = (med: any) => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (variant === 'navbar' || variant === 'navbar-mobile') {
      setQueryValue('');
    }
    router.push(`/medicines/detail?id=${med.id}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!isOpen && query.trim().length >= 1) setIsOpen(true);
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen && activeIndex >= 0 && suggestions[activeIndex]) {
        selectMedicine(suggestions[activeIndex]);
      } else {
        executeSearch();
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  const isHero = variant === 'hero';
  const isCatalog = variant === 'catalog';
  const isMobileNav = variant === 'navbar-mobile';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <label htmlFor={inputId} className="sr-only">
        Search medicines, brands, or compositions
      </label>

      <div
        className={
          isHero
            ? 'w-full bg-white p-1.5 sm:p-2 rounded-2xl sm:rounded-full border-2 border-slate-200/90 shadow-lg flex flex-col sm:flex-row items-stretch sm:items-center gap-2 focus-within:border-brand-500 transition-colors'
            : 'relative w-full'
        }
      >
        <div className="relative flex-1 flex items-center">
          <button
            type="button"
            onClick={() => executeSearch()}
            aria-label="Run search"
            className={`absolute flex items-center justify-center rounded-full text-slate-400 hover:text-brand-600 transition-colors min-h-[28px] min-w-[28px] ${
              isMobileNav ? 'left-2' : isCatalog ? 'left-2.5' : 'left-3'
            }`}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-brand-600" aria-hidden="true" />
            ) : (
              <Search className={isMobileNav ? 'w-4 h-4' : 'w-4.5 h-4.5'} aria-hidden="true" />
            )}
          </button>

          <input
            id={inputId}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-activedescendant={
              isOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
            }
            placeholder={placeholder}
            value={query}
            onChange={(e) => {
              setQueryValue(e.target.value);
              if (e.target.value.trim().length >= 1) setIsOpen(true);
            }}
            onFocus={() => {
              if (query.trim().length >= 1 && (suggestions.length > 0 || matchedBrands.length > 0)) {
                setIsOpen(true);
              }
            }}
            onKeyDown={handleKeyDown}
            className={
              isHero
                ? 'w-full pl-11 pr-9 py-2.5 sm:py-3 bg-transparent text-sm sm:text-base font-medium text-slate-800 focus:outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden'
                : isMobileNav
                  ? 'w-full bg-slate-50/80 border border-slate-200 text-slate-800 rounded-full py-2 pl-9 pr-9 focus:outline-none focus:border-brand-500 focus:bg-white transition-all text-xs sm:text-sm font-medium shadow-inner [&::-webkit-search-cancel-button]:hidden'
                  : isCatalog
                    ? 'w-full bg-slate-100/90 border border-slate-200/80 text-slate-900 text-sm font-semibold rounded-full py-2.5 pl-10 pr-9 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 focus:bg-white transition-all placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden'
                    : 'w-full bg-slate-50/70 border-2 border-slate-100 text-slate-800 rounded-full py-3 pl-11 pr-10 focus:outline-none focus:border-brand-500 focus:bg-white transition-all text-sm font-medium shadow-inner [&::-webkit-search-cancel-button]:hidden'
            }
          />

          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQueryValue('');
                setSuggestions([]);
                setIsOpen(false);
                setActiveIndex(-1);
              }}
              aria-label="Clear search query"
              className="absolute right-2.5 flex items-center justify-center rounded-full p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors min-h-[28px] min-w-[28px]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {isHero && (
          <button
            type="button"
            onClick={() => executeSearch()}
            className="w-full sm:w-auto bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 px-7 rounded-xl sm:rounded-full text-sm transition-colors shadow-md shrink-0 flex items-center justify-center gap-2"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Search</span>
          </button>
        )}
      </div>

      {/* Screen reader status announcement (debounced alongside fetch) */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveStatus}
      </div>

      {/* Type-Ahead Suggestions Dropdown */}
      {isOpen && query.trim().length >= 1 && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Product search suggestions"
          className={`absolute top-full mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden z-[70] text-left ${
            isHero
              ? 'left-0 right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[max(100%,min(860px,calc(100vw-2rem)))]'
              : variant === 'navbar'
                ? 'left-0 right-0 lg:right-auto lg:left-1/2 lg:-translate-x-1/2 lg:w-[max(100%,min(720px,calc(100vw-2rem)))]'
                : 'left-0 right-0'
          }`}
        >
          {/* Quick Brand / Category Chips */}
          {(matchedBrands.length > 0 || matchedCategories.length > 0) && (
            <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-100 flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mr-1">
                Quick Jump:
              </span>
              {matchedCategories.map((cat) => (
                <button
                  key={`cat-${cat.id}`}
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    router.push(`/medicines?category=${encodeURIComponent(cat.slug)}`);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100 transition-colors"
                >
                  <Tag className="w-3 h-3" aria-hidden="true" />
                  <span>{cat.name}</span>
                </button>
              ))}
              {matchedBrands.map((b) => (
                <button
                  key={`brand-${b.id}`}
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    router.push(`/medicines?brand=${encodeURIComponent(b.slug)}`);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                >
                  <Building2 className="w-3 h-3" aria-hidden="true" />
                  <span>Brand: {b.name}</span>
                </button>
              ))}
            </div>
          )}

          {suggestions.length > 0 ? (
            <>
              <div className="px-4 py-2 flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-50">
                <span>Suggested Products ({totalMatches} match{totalMatches === 1 ? '' : 'es'})</span>
                <span className="hidden sm:inline text-[10px] font-semibold normal-case text-slate-400">
                  Use ↑ ↓ keys &amp; Enter
                </span>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
                {suggestions.map((med, index) => {
                  const isHighlighted = index === activeIndex;
                  const img = getPrimaryMedicineImage(med.images);
                  const displayPrice = med.discountPrice || med.price;

                  return (
                    <div
                      key={med.id}
                      id={`${listboxId}-opt-${index}`}
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectMedicine(med)}
                      className={`px-4 py-3 cursor-pointer flex items-center gap-3 transition-colors ${
                        isHighlighted ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <img
                        src={img}
                        alt={med.name}
                        onError={handleMedicineImageError}
                        className="w-11 h-11 object-contain rounded-xl border border-slate-100 p-1 shrink-0 bg-white"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm font-bold text-slate-900 truncate">
                            <HighlightMatch text={med.name} query={query} />
                          </h4>
                          {med.prescriptionRequired && (
                            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200">
                              Rx
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          <HighlightMatch
                            text={med.composition || med.genericName || 'Speciality Formulation'}
                            query={query}
                          />
                        </p>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 font-semibold mt-0.5 truncate">
                          {(med.brand?.name || med.manufacturer) && (
                            <span className="text-slate-600">
                              <HighlightMatch text={med.brand?.name || med.manufacturer} query={query} />
                            </span>
                          )}
                          {med.packSize && <span>• {med.packSize}</span>}
                          {med.categoryDetail?.name && <span>• {med.categoryDetail.name}</span>}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-extrabold text-brand-600">
                          ₹{formatCurrency(Number(displayPrice || 0))}
                        </p>
                        {med.discountPrice && Number(med.price) > Number(med.discountPrice) && (
                          <p className="text-[10px] text-slate-400 line-through">
                            ₹{formatCurrency(Number(med.price))}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => executeSearch()}
                className="w-full bg-slate-50 px-4 py-3 text-center text-xs sm:text-sm font-bold text-brand-600 hover:bg-brand-50 cursor-pointer transition-colors border-t border-slate-100 flex items-center justify-center gap-1.5"
              >
                <span>View all {totalMatches} results for &ldquo;{query.trim()}&rdquo;</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : !loading ? (
            <div className="p-6 text-center space-y-2">
              <Pill className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-700">
                No products matched &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="text-xs text-slate-500">
                Try searching by molecule name (e.g. Erlotinib), brand (e.g. Natco), or dosage.
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  router.push('/medicines');
                }}
                className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:underline"
              >
                Browse full catalog <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="p-4 text-center text-xs text-slate-500 font-medium flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand-600" aria-hidden="true" />
              Searching products...
            </div>
          )}
        </div>
      )}
    </div>
  );
}

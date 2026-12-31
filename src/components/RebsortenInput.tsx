import React, { useId, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { BESCHRIFTUNG } from './FormFields';
import { RebsorteIcon } from './RebsorteIcon';
import { uniqueRebsorten } from '../lib/wineFields';

interface RebsortenInputProps {
  label?: string;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
}

/**
 * Mehrere Rebsorten als Chips. Hinzufügen per Vorschlag, Enter, Komma
 * oder einfach Weitertippen und Feld verlassen.
 */
export function RebsortenInput({ label, options, value, onChange }: RebsortenInputProps) {
  const [text, setText] = useState('');
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const chosen = new Set(value.map(v => v.toLowerCase()));
  const query = text.trim().toLowerCase();
  const suggestions = options
    .filter(o => !chosen.has(o.toLowerCase()))
    .filter(o => !query || o.toLowerCase().includes(query));

  const add = (raw: string) => {
    const next = uniqueRebsorten([...value, ...raw.split(',')]);
    if (next.length !== value.length) onChange(next);
    setText('');
  };

  const remove = (sorte: string) => onChange(value.filter(v => v !== sorte));

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative space-y-1.5" ref={wrapperRef}>
      {label && (
        <label htmlFor={id} className={BESCHRIFTUNG}>
          {label}
          {value.length > 1 && <span className="ml-2 text-xs font-normal text-muted">Cuvée aus {value.length} Sorten</span>}
        </label>
      )}
      <div
        className="w-full min-h-12 px-2 py-1.5 bg-field border border-transparent focus-within:border-brand focus-within:bg-white rounded-lg flex flex-wrap items-center gap-1.5 cursor-text"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map(sorte => (
          <span
            key={sorte}
            className="flex items-center gap-1 pl-3 h-9 bg-white border border-line-strong rounded-full text-[15px] font-medium text-ink"
          >
            <RebsorteIcon rebsorte={sorte} className="w-3 h-3" />
            {sorte}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); remove(sorte); }}
              className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-field text-muted"
              aria-label={`${sorte} entfernen`}
            >
              <X className="w-4 h-4" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={text}
          onChange={e => {
            const v = e.target.value;
            if (v.includes(',')) add(v);
            else setText(v);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => { if (text.trim()) add(text); }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (text.trim()) add(text);
            } else if (e.key === 'Backspace' && !text && value.length > 0) {
              remove(value[value.length - 1]);
            }
          }}
          placeholder={value.length ? 'Weitere Sorte …' : 'z. B. Merlot – für Cuvées mehrere'}
          className="flex-1 min-w-[8rem] px-1 h-9 bg-transparent text-base outline-none"
          autoComplete="off"
          enterKeyHint="done"
        />
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul className="absolute z-10 w-full mt-1 max-h-60 overflow-auto bg-white border border-line rounded-md shadow-lg">
          {suggestions.map(option => (
            <li
              key={option}
              className="px-3 min-h-11 text-base cursor-pointer hover:bg-field flex items-center gap-2"
              // mousedown statt click: sonst verliert das Eingabefeld vorher den Fokus
              // und würde den angefangenen Text schon als eigene Sorte übernehmen.
              onMouseDown={e => {
                e.preventDefault();
                add(option);
              }}
            >
              <span className="text-base leading-none"><RebsorteIcon rebsorte={option} /></span>
              <span>{option}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

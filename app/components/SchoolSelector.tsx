"use client";

import { ChevronDown, School } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

type SchoolOption = { id: number; name: string; city: string };

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en-NZ");
}

export default function SchoolSelector({ onChange }: { onChange: (school: string) => void }) {
  const inputId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [other, setOther] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError("");
    async function loadSchools() {
      try {
        const response = await fetch("/api/schools", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("School list unavailable");
        const result: { schools: SchoolOption[] } = await response.json();
        if (!Array.isArray(result.schools) || result.schools.length === 0) throw new Error("School list is empty");
        setSchools(result.schools);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Unable to load schools", error);
        setListError("School list is unavailable. Try again or choose Other / homeschool.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadSchools();
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (open && activeIndex >= 0) {
      listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  const search = normalize(query.trim());
  const matches = schools.filter((school) => normalize(`${school.name} ${school.city}`).includes(search));
  const visibleSchools = matches.slice(0, 50);
  const optionCount = visibleSchools.length + 1;

  function choose(index: number) {
    const selected = visibleSchools[index];
    if (selected) {
      setQuery(selected.name);
      setOther(false);
      onChange(selected.name);
    } else {
      setQuery("");
      setOther(true);
      onChange("");
    }
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block text-sm font-black text-[#6d6255]">
        Child&apos;s school <span className="text-[#d11a2a]">*</span>
      </label>
      <div className="relative">
        <div className="soft-inset rounded-[1.35rem] bg-[#fffaf0]/82 p-2">
          <div className="flex min-h-14 items-center gap-2 rounded-[1rem] bg-white/72 px-4">
            <School className="h-5 w-5 flex-none text-[#8d7c6b]" />
            <input
              ref={inputRef}
              id={inputId}
              role={other ? undefined : "combobox"}
              aria-autocomplete={other ? undefined : "list"}
              aria-expanded={other ? undefined : open}
              aria-controls={!other && open ? listId : undefined}
              aria-activedescendant={!other && open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
              aria-required="true"
              autoComplete="off"
              value={query}
              placeholder={other ? "Enter school name or homeschool" : "Search or select a school"}
              onFocus={() => { if (!other) setOpen(true); }}
              onBlur={() => { setOpen(false); setActiveIndex(-1); }}
              onChange={(event) => {
                const value = event.target.value;
                setQuery(value);
                setActiveIndex(-1);
                if (!other) setOpen(true);
                onChange(other ? value : "");
              }}
              onKeyDown={(event) => {
                if (other) return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setOpen(true);
                  setActiveIndex((current) => event.key === "ArrowDown"
                    ? Math.min(current + 1, optionCount - 1)
                    : current < 0 ? optionCount - 1 : Math.max(current - 1, 0));
                } else if (event.key === "Enter" && open && activeIndex >= 0) {
                  event.preventDefault();
                  choose(activeIndex);
                } else if (event.key === "Escape" && open) {
                  event.preventDefault();
                  setOpen(false);
                  setActiveIndex(-1);
                }
              }}
              className="min-w-0 flex-1 bg-transparent py-4 text-base font-medium text-[#2a2722] outline-none placeholder:text-[#9c8e7d]"
            />
            <button type="button" aria-label={other ? "Choose a listed school" : "Show school options"} onMouseDown={(event) => event.preventDefault()} onClick={() => {
              if (other) { setOther(false); setQuery(""); onChange(""); setOpen(true); }
              else setOpen((current) => !current);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }} className="rounded-lg p-2 text-[#6d6255] hover:bg-[#fff8eb]"><ChevronDown size={18} /></button>
          </div>
        </div>
        {open && !other && (
          <div className="absolute left-0 right-0 z-30 mt-1 rounded-2xl border border-[#d9cdbd] bg-[#fffaf0] p-2 shadow-lg">
            {loading && <p className="px-3 py-2 text-sm text-[#6d6255]">Loading schools...</p>}
            {!loading && !listError && matches.length === 0 && <p className="px-3 py-2 text-sm text-[#6d6255]">No matching schools found.</p>}
            <ul ref={listRef} id={listId} role="listbox" aria-label="Schools" className="max-h-60 overflow-y-auto">
              {visibleSchools.map((school, index) => (
                <li key={school.id} id={`${listId}-${index}`} role="option" aria-selected={activeIndex === index} data-index={index} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(index)} className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${activeIndex === index ? "bg-[#a9d8d0]/60" : "hover:bg-[#a9d8d0]/40"}`}>
                  <span className="font-bold">{school.name}</span>{school.city && <span className="text-[#6d6255]"> — {school.city}</span>}
                </li>
              ))}
              <li id={`${listId}-${visibleSchools.length}`} role="option" aria-selected={activeIndex === visibleSchools.length} data-index={visibleSchools.length} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(visibleSchools.length)} className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-bold ${activeIndex === visibleSchools.length ? "bg-[#a9d8d0]/60" : "hover:bg-[#a9d8d0]/40"}`}>Other / homeschool</li>
            </ul>
            {matches.length > visibleSchools.length && <p className="px-3 py-2 text-xs text-[#6d6255]">Showing 50 of {matches.length} schools. Type to narrow the list.</p>}
          </div>
        )}
      </div>
      {listError && <p role="alert" className="mt-2 text-sm text-[#a12d21]">{listError} <button type="button" onClick={() => setAttempt((current) => current + 1)} className="font-bold underline">Retry</button></p>}
      <p className="mt-2 text-xs text-[#6d6255]">School data: <a className="underline" href="https://www.educationcounts.govt.nz/directories/list-of-nz-schools" target="_blank" rel="noreferrer">Ministry of Education</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
    </div>
  );
}

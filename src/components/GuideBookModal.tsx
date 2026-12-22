import React, { useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { countCategories } from '../lib/parser';
import { MathText } from './MathText';
import type { Question } from '../types';

interface GuideBookModalProps {
  open: boolean;
  initialCategory: string;
  questions: Question[];
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const GuideBookModal: React.FC<GuideBookModalProps> = ({
  open,
  initialCategory,
  questions,
  onClose,
  onToast,
}) => {
  const [selectedCat, setSelectedCat] = useState(initialCategory);
  const [answerKeyMode, setAnswerKeyMode] = useState(false);
  const [showExp, setShowExp] = useState(true);

  React.useEffect(() => {
    if (open) {
      setSelectedCat(initialCategory);
    }
  }, [open, initialCategory]);

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  const effectiveCat = selectedCat && catCounts[selectedCat] ? selectedCat : '';

  const sections = useMemo(() => {
    const names = effectiveCat ? [effectiveCat] : catNames;
    return names.map((name) => ({
      name,
      items: questions.filter((q) => q.cat === name),
    }));
  }, [effectiveCat, catNames, questions]);

  const totalCount = useMemo(
    () => sections.reduce((sum, sec) => sum + sec.items.length, 0),
    [sections],
  );

  if (!open) return null;

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      onToast('এখানে print বন্ধ। পেজটি সরাসরি browser-এ খুলুন।');
    }
  };

  return (
    <div
      className="guide-print-root fixed inset-0 z-50 overflow-y-auto bg-[#e5e9e7]"
      role="dialog"
      aria-modal="true"
      aria-label="Guide Book Preview"
    >
      {/* Toolbar */}
      <div className="no-print sticky top-0 z-10 border-b border-white/10 bg-emerald-deep text-white shadow-md">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={handlePrint}
            className="btn-brass h-10 px-4 text-sm"
          >
            <Printer className="h-4 w-4" />
            Save as PDF · PDF সংরক্ষণ
          </button>

          <select
            value={effectiveCat}
            onChange={(e) => setSelectedCat(e.target.value)}
            className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-sm text-white focus:bg-white focus:text-ink"
          >
            <option value="" className="text-ink">
              সব বিষয় ({questions.length})
            </option>
            {catNames.map((name) => (
              <option key={name} value={name} className="text-ink">
                {name} ({catCounts[name]})
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-sm text-white/90 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={answerKeyMode}
              onChange={(e) => setAnswerKeyMode(e.target.checked)}
              className="h-4 w-4 accent-brass"
            />
            Answer key শেষে (অনুশীলন-শিট)
          </label>

          {!answerKeyMode && (
            <label className="inline-flex items-center gap-2 text-sm text-white/90 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showExp}
                onChange={(e) => setShowExp(e.target.checked)}
                className="h-4 w-4 accent-brass"
              />
              ব্যাখ্যা সহ
            </label>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3.5 py-2 text-sm font-medium text-white hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            <X className="h-4 w-4" />
            Close · বন্ধ
          </button>
        </div>
      </div>

      {/* Printable A4 container */}
      <div className="guide-print-page mx-auto my-6 max-w-[1000px] rounded-xl bg-white p-8 sm:p-12 shadow-xl border border-line">
        {/* Cover page */}
        <div className="guide-cover mb-12 border border-brass-line bg-canvas/40 px-6 py-24 text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-brass uppercase">
            Proggachorcha · BCS Preliminary Compendium
          </p>
          <h1 className="mt-4 text-4xl sm:text-5xl font-bold text-emerald-deep">
            প্রজ্ঞাচর্চা গাইড বই
          </h1>
          <p className="mt-3 text-lg text-ink-muted">
            প্রশ্ন, উত্তর ও ব্যাখ্যামূলক সংকলন
          </p>
          <div className="mx-auto my-8 h-px w-24 bg-brass" />
          <p className="text-base font-medium text-ink tabular-nums">
            {effectiveCat || 'সব বিষয়'} · {totalCount}টি প্রশ্ন
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {new Date().toLocaleDateString('bn-BD')}
          </p>
          <p className="mt-6 text-sm font-semibold text-emerald-brand">
            {answerKeyMode
              ? 'Practice Sheet + Answer Key'
              : 'Study Guide (Answers Marked)'}
          </p>
          <p className="mt-12 text-xs text-ink-soft">Compiled by QA Nafi</p>
        </div>

        {/* Question Sections */}
        {sections.map((section) => (
          <section key={section.name} className="guide-section mb-12">
            <h2 className="mb-5 flex items-baseline justify-between border-b-2 border-emerald-deep pb-2 text-2xl font-bold text-ink">
              <span>{section.name}</span>
              <span className="text-sm font-medium text-ink-muted tabular-nums">
                {section.items.length}টি প্রশ্ন
              </span>
            </h2>
            <div className="guide-columns">
              {section.items.map((q, idx) => (
                <article key={q.id} className="guide-question mb-5">
                  <div className="text-[15.5px] font-semibold leading-[1.6] text-ink">
                    <span className="tabular-nums mr-1.5">{idx + 1}.</span>
                    <MathText text={q.q} cat={q.cat} />
                  </div>
                  <div className="mt-1.5 space-y-0.5 pl-5 text-[14.5px] leading-[1.6]">
                    {q.opts.map((opt, optIdx) => {
                      const isCorrect = !answerKeyMode && optIdx === q.ans;
                      return (
                        <div
                          key={optIdx}
                          className={
                            isCorrect ? 'font-semibold text-ok' : 'text-ink-muted'
                          }
                        >
                          <span className="text-[14px] font-semibold mr-1.5">
                            {OPTION_LETTERS[optIdx]}.
                          </span>
                          <MathText text={opt} cat={q.cat} />
                          {isCorrect ? ' ✓' : ''}
                        </div>
                      );
                    })}
                  </div>
                  {!answerKeyMode && showExp && q.exp && (
                    <div className="mt-2 ml-5 rounded-lg border border-brass-line bg-brass-tint px-3 py-2 text-[13px] leading-relaxed text-ink">
                      <MathText text={q.exp} cat={q.cat} />
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}

        {/* Answer Key Appendix */}
        {answerKeyMode && (
          <section className="guide-section">
            <h2 className="mb-6 border-b-2 border-emerald-deep pb-2 text-2xl font-bold text-ink">
              Answer Key · উত্তরমালা
            </h2>
            <div className="space-y-6">
              {sections.map((section) => (
                <div key={section.name}>
                  <h3 className="mb-2.5 text-base font-bold text-emerald-deep">
                    {section.name}
                  </h3>
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                    {section.items.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-lg border border-line px-2 py-1 text-center text-sm font-mono tabular-nums"
                      >
                        <span className="text-ink-muted mr-1">{idx + 1}.</span>
                        <span className="font-semibold text-ink">
                          {OPTION_LETTERS[q.ans]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

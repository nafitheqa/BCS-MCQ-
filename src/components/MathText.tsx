import React from 'react';

const DIGIT = '[0-9\\u09E6-\\u09EF]';
const ATOM = `(?:${DIGIT}+(?:\\.${DIGIT}+)?[a-zA-Z]?[²³]?|[a-zA-Z][²³]?)`;
const TERM = `(?:\\(([^()\\/]{1,30})\\)|(${ATOM}))`;
const FRAC_RE = new RegExp(
  `(?<![\\/\\w\\u0980-\\u09FF²³])${TERM}\\/${TERM}(?![\\/\\w\\u0980-\\u09FF²³])`,
  'g',
);

interface MathTextProps {
  text: string;
  cat?: string;
  className?: string;
}

/**
 * Safely renders mathematical fractions such as 1/x or (x+1)/(x-1) as vertical
 * stacked fractions as React elements (no raw HTML injection). Skips English category.
 */
export const MathText: React.FC<MathTextProps> = ({ text, cat, className }) => {
  const safe = text == null ? '' : String(text);
  if (cat && /english|ইংরেজি/i.test(cat)) {
    return <span className={className}>{safe}</span>;
  }

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  FRAC_RE.lastIndex = 0;

  while ((match = FRAC_RE.exec(safe)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(safe.slice(lastIndex, match.index));
    }
    const num = match[1] || match[2];
    const den = match[3] || match[4];
    nodes.push(
      <span className="math-frac" key={`${match.index}-${num}-${den}`}>
        <span>{num}</span>
        <span>{den}</span>
      </span>,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < safe.length) {
    nodes.push(safe.slice(lastIndex));
  }

  return <span className={className}>{nodes}</span>;
};

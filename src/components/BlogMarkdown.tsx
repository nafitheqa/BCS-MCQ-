import React from 'react';

interface BlogMarkdownProps {
  content: string;
  fontScale?: 'sm' | 'md' | 'lg';
  compact?: boolean;
}

function isSafeHttpsLink(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Pure React inline formatter — zero dangerouslySetInnerHTML, zero XSS risk.
 * Supports **bold**, *italic*, `code`, and [label](https://...).
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(\[[^\]]+\]\(https:\/\/[^)\s]+\)|\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (raw.startsWith('[')) {
      const linkMatch = raw.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
      if (linkMatch && isSafeHttpsLink(linkMatch[2])) {
        tokens.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-emerald-deep underline decoration-emerald-brand/60 underline-offset-2 hover:decoration-emerald-brand"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        tokens.push(raw);
      }
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={key} className="font-bold text-ink">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={key}
          className="rounded-md bg-emerald-tint/60 px-1.5 py-0.5 font-mono text-[0.9em] font-semibold text-emerald-deep"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={key} className="italic">
          {raw.slice(1, -1)}
        </em>,
      );
    } else {
      tokens.push(raw);
    }

    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

export const BlogMarkdown: React.FC<BlogMarkdownProps> = ({
  content,
  fontScale = 'md',
  compact = false,
}) => {
  const sizeClass =
    fontScale === 'sm'
      ? 'text-[14px] leading-[1.75]'
      : fontScale === 'lg'
        ? 'text-[17.5px] leading-[1.85]'
        : 'text-[15.5px] leading-[1.8]';

  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code / formula block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`b-${blockKey++}`}
          className="overflow-x-auto rounded-xl border border-emerald-brand/30 bg-emerald-tint/25 p-3.5 font-mono text-[13px] leading-relaxed text-emerald-deep whitespace-pre-wrap break-words"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`b-${blockKey++}`} className="border-line my-2" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-xl sm:text-2xl font-bold text-ink mt-3'
          : level === 2
            ? 'text-lg sm:text-xl font-bold text-emerald-deep mt-2.5'
            : 'text-base sm:text-lg font-bold text-ink mt-2';
      blocks.push(
        <h3 key={`b-${blockKey++}`} className={`${cls} leading-snug`}>
          {renderInline(text, `h-${blockKey}`)}
        </h3>,
      );
      i++;
      continue;
    }

    // Standalone HTTPS image: ![alt](https://...)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)$/);
    if (imgMatch && isSafeHttpsLink(imgMatch[2])) {
      blocks.push(
        <figure key={`b-${blockKey++}`} className="my-2 overflow-hidden rounded-2xl border border-line bg-canvas">
          <img
            src={imgMatch[2]}
            alt={imgMatch[1] || 'ব্লগ ছবি'}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-[420px] w-full object-cover"
          />
          {imgMatch[1] && (
            <figcaption className="px-3 py-1.5 text-center text-xs text-ink-muted">
              {imgMatch[1]}
            </figcaption>
          )}
        </figure>,
      );
      i++;
      continue;
    }

    // Blockquote / highlight callout box
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`b-${blockKey++}`}
          className="rounded-r-xl border-l-4 border-brass bg-brass-tint/45 px-4 py-3 text-ink whitespace-pre-wrap"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className={idx > 0 ? 'mt-1.5' : ''}>
              {renderInline(ql, `q-${blockKey}-${idx}`)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`b-${blockKey++}`} className="list-disc space-y-1.5 pl-5 text-ink">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${blockKey}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`b-${blockKey++}`} className="list-decimal space-y-1.5 pl-5 text-ink">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${blockKey}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Regular paragraph (preserve soft line breaks inside paragraph)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('#') ||
        next.startsWith('>') ||
        next.startsWith('```') ||
        /^[-*•]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^!\[[^\]]*\]\(https:\/\/[^)\s]+\)$/.test(next)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`b-${blockKey++}`} className="text-ink break-words">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl, `p-${blockKey}-${idx}`)}
          </React.Fragment>
        ))}
      </p>,
    );
  }

  return (
    <div
      className={`${compact ? 'space-y-2.5' : 'space-y-4'} font-['Noto_Serif_Bengali','Noto_Sans_Bengali',serif] ${sizeClass}`}
    >
      {blocks}
    </div>
  );
};

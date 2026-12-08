import { isValidElement, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sanitizeMarkdownUrl } from '../utils/sanitize';
import { MermaidDiagram } from './MermaidDiagram';

interface MarkdownViewProps {
  projectId: string;
  content: string;
  className?: string;
  onNavigateRelative?: (href: string) => boolean;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Strips HTML comments (`<!-- ... -->`) from Markdown outside fenced code blocks
 * so template scaffolding comments are hidden in rendered previews.
 */
export function stripMarkdownHtmlComments(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let activeFence: { char: string; len: number } | null = null;
  let inHtmlComment = false;

  for (const line of lines) {
    if (!inHtmlComment) {
      const fenceMatch = FENCE_RE.exec(line);
      if (fenceMatch?.[1]) {
        const marker = fenceMatch[1];
        const char = marker[0]!;
        if (!activeFence) {
          activeFence = { char, len: marker.length };
          out.push(line);
          continue;
        }
        if (
          activeFence.char === char &&
          marker.length >= activeFence.len &&
          line.slice(fenceMatch[0].length).trim() === ''
        ) {
          activeFence = null;
          out.push(line);
          continue;
        }
      }
      if (activeFence) {
        out.push(line);
        continue;
      }
    }

    let remaining = line;
    let cleaned = '';
    while (remaining.length > 0) {
      if (inHtmlComment) {
        const endIdx = remaining.indexOf('-->');
        if (endIdx === -1) {
          remaining = '';
          break;
        }
        inHtmlComment = false;
        remaining = remaining.slice(endIdx + 3);
      } else {
        const startIdx = remaining.indexOf('<!--');
        if (startIdx === -1) {
          cleaned += remaining;
          remaining = '';
          break;
        }
        cleaned += remaining.slice(0, startIdx);
        const afterStart = remaining.slice(startIdx + 4);
        const endIdx = afterStart.indexOf('-->');
        if (endIdx === -1) {
          inHtmlComment = true;
          remaining = '';
        } else {
          remaining = afterStart.slice(endIdx + 3);
        }
      }
    }

    if (line.includes('<!--') || inHtmlComment || line.includes('-->')) {
      if (cleaned.trim() !== '') {
        out.push(cleaned);
      }
    } else {
      out.push(cleaned);
    }
  }

  return out.join('\n');
}

function isExternalOrRootHref(href: string): boolean {
  return (
    /^(?:https?:|mailto:|tel:)/i.test(href) ||
    href.startsWith('#') ||
    href.startsWith('/')
  );
}

function rewriteAssetSrc(projectId: string, src?: string): string | undefined {
  if (!src) {
    return src;
  }
  if (/^(?:https?:|data:|\/)/i.test(src)) {
    return src;
  }
  const match = /^(?:\.\/|\.\.\/)*assets\/([^/?#]+)$/.exec(src.trim());
  if (match?.[1]) {
    return `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(match[1])}`;
  }
  return src;
}

function extractCodeText(children: ReactNode): string {
  if (typeof children === 'string') {
    return children;
  }
  if (Array.isArray(children)) {
    return children.map((c) => (typeof c === 'string' ? c : '')).join('');
  }
  return '';
}

export function MarkdownView({
  projectId,
  content,
  className = '',
  onNavigateRelative,
}: MarkdownViewProps) {
  const renderedContent = stripMarkdownHtmlComments(content);
  return (
    <div className={`hangar-prose ${className}`}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={sanitizeMarkdownUrl}
        components={{
          pre: ({ children, ...props }) => {
            if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
              const cls = children.props.className ?? '';
              if (/\blanguage-mermaid\b/.test(cls)) {
                const code = extractCodeText(children.props.children).replace(
                  /\n$/,
                  '',
                );
                return <MermaidDiagram code={code} />;
              }
            }
            return <pre {...props}>{children}</pre>;
          },
          img: ({ src, alt, ...props }) => {
            const resolvedSrc = rewriteAssetSrc(projectId, src);
            if (!resolvedSrc) {
              return null;
            }
            return (
              <img
                {...props}
                src={resolvedSrc}
                alt={alt ?? ''}
                loading="lazy"
              />
            );
          },
          a: ({ href, children, onClick, ...props }) => {
            if (!href) {
              return <span>{children}</span>;
            }
            const isExternal = /^https?:\/\//i.test(href);
            const isRelative = !isExternalOrRootHref(href);
            return (
              <a
                {...props}
                href={href}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noreferrer noopener' : undefined}
                onClick={(e) => {
                  onClick?.(e);
                  if (e.defaultPrevented) {
                    return;
                  }
                  if (isRelative && onNavigateRelative && onNavigateRelative(href)) {
                    e.preventDefault();
                  }
                }}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {renderedContent}
      </Markdown>
    </div>
  );
}

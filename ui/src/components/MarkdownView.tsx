import { isValidElement, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sanitizeMarkdownUrl } from '../utils/sanitize';
import { MermaidDiagram } from './MermaidDiagram';

interface MarkdownViewProps {
  projectId: string;
  content: string;
  className?: string;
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
}: MarkdownViewProps) {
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
          a: ({ href, children, ...props }) => {
            if (!href) {
              return <span>{children}</span>;
            }
            const isExternal = /^https?:\/\//i.test(href);
            return (
              <a
                {...props}
                href={href}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noreferrer noopener' : undefined}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}

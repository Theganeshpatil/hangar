import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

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
  const match = /^(?:\.\.\/)*assets\/([^/?#]+)$/.exec(src.trim());
  if (match?.[1]) {
    return `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(match[1])}`;
  }
  return src;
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
        urlTransform={(url) => url}
        components={{
          img: ({ src, alt, ...props }) => (
            <img
              {...props}
              src={rewriteAssetSrc(projectId, src)}
              alt={alt ?? ''}
              loading="lazy"
            />
          ),
          a: ({ href, children, ...props }) => {
            const isExternal = href ? /^https?:\/\//i.test(href) : false;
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

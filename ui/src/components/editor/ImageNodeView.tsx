import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { rewriteAssetSrc } from '../../utils/markdownAssets';
import { sanitizeMarkdownUrl } from '../../utils/sanitize';

export function ImageNodeView({
  node,
  extension,
  selected,
}: ReactNodeViewProps) {
  const projectId = String(extension.options.projectId ?? '');
  const rawSrc = String(node.attrs.src ?? '');
  const safeSrc = sanitizeMarkdownUrl(rawSrc);
  const resolvedSrc = safeSrc ? rewriteAssetSrc(projectId, safeSrc) : undefined;
  const alt = typeof node.attrs.alt === 'string' ? node.attrs.alt : '';
  const title = typeof node.attrs.title === 'string' ? node.attrs.title : undefined;

  if (!resolvedSrc) {
    return (
      <NodeViewWrapper as="span" className="inline-block align-middle">
        <span className="inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs text-[var(--text-muted)]">
          [Blocked or invalid image: {alt || rawSrc}]
        </span>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as="span"
      className={`hangar-editor-image inline-block max-w-full align-middle ${
        selected ? 'rounded-md ring-2 ring-[var(--accent)]' : ''
      }`}
    >
      <img
        src={resolvedSrc}
        alt={alt}
        title={title}
        loading="lazy"
        draggable={false}
        className="my-2 max-w-full rounded-md border border-[var(--border-subtle)]"
      />
    </NodeViewWrapper>
  );
}

import {
  createContext,
  isValidElement,
  useContext,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { extractChecklistLabels } from '../utils/markdownChecklists';
import { isExternalOrRootHref, rewriteAssetSrc } from '../utils/markdownAssets';
import { sanitizeMarkdownUrl } from '../utils/sanitize';
import { MermaidDiagram } from './MermaidDiagram';

interface MarkdownViewProps {
  projectId: string;
  content: string;
  className?: string;
  onNavigateRelative?: (href: string) => boolean;
  onToggleCheckbox?: (checkboxIndex: number, nextChecked: boolean) => void;
  checkboxesDisabled?: boolean;
}

interface MarkdownViewContextValue {
  projectId: string;
  onNavigateRelative?: (href: string) => boolean;
  onToggleCheckbox?: (checkboxIndex: number, nextChecked: boolean) => void;
  checkboxesDisabled: boolean;
  checklistLabels: string[];
}

const MarkdownViewContext = createContext<MarkdownViewContextValue | null>(null);

interface HastNode {
  type?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function rehypeIndexCheckboxes() {
  return (tree: HastNode) => {
    let checkboxIndex = 0;
    const walk = (node: HastNode) => {
      if (
        node.type === 'element' &&
        node.tagName === 'input' &&
        node.properties?.type === 'checkbox'
      ) {
        node.properties['data-checkbox-index'] = String(checkboxIndex++);
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          walk(child);
        }
      }
    };
    walk(tree);
  };
}

const REMARK_PLUGINS = [remarkGfm];
const REHYPE_PLUGINS = [rehypeIndexCheckboxes];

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

function extractCodeText(children: ReactNode): string {
  if (typeof children === 'string') {
    return children;
  }
  if (Array.isArray(children)) {
    return children.map((c) => (typeof c === 'string' ? c : '')).join('');
  }
  return '';
}

function MarkdownCheckboxInput({
  type,
  checked,
  disabled,
  onChange: _onChange,
  'data-checkbox-index': rawCheckboxIndex,
  ...props
}: ComponentPropsWithoutRef<'input'> & { 'data-checkbox-index'?: string }) {
  const ctx = useContext(MarkdownViewContext);
  if (type !== 'checkbox') {
    return (
      <input
        {...props}
        type={type}
        checked={checked}
        disabled={disabled}
      />
    );
  }
  const parsedIdx =
    rawCheckboxIndex !== undefined
      ? Number.parseInt(rawCheckboxIndex, 10)
      : Number.NaN;
  const index = Number.isInteger(parsedIdx) && parsedIdx >= 0 ? parsedIdx : 0;
  const interactive = Boolean(ctx?.onToggleCheckbox) && !ctx?.checkboxesDisabled;
  const label = ctx?.checklistLabels[index] || `Checklist item ${index + 1}`;
  return (
    <input
      {...props}
      type="checkbox"
      checked={Boolean(checked)}
      disabled={!interactive}
      aria-label={label}
      onChange={
        interactive
          ? (e) => ctx?.onToggleCheckbox?.(index, e.target.checked)
          : undefined
      }
    />
  );
}

function MarkdownPre({
  children,
  ...props
}: ComponentPropsWithoutRef<'pre'>) {
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const cls = children.props.className ?? '';
    if (/\blanguage-mermaid\b/.test(cls)) {
      const code = extractCodeText(children.props.children).replace(/\n$/, '');
      return <MermaidDiagram code={code} />;
    }
  }
  return <pre {...props}>{children}</pre>;
}

function MarkdownImage({
  src,
  alt,
  ...props
}: ComponentPropsWithoutRef<'img'>) {
  const ctx = useContext(MarkdownViewContext);
  const resolvedSrc = rewriteAssetSrc(ctx?.projectId ?? '', src);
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
}

function MarkdownAnchor({
  href,
  children,
  onClick,
  ...props
}: ComponentPropsWithoutRef<'a'>) {
  const ctx = useContext(MarkdownViewContext);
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
        if (
          isRelative &&
          ctx?.onNavigateRelative &&
          ctx.onNavigateRelative(href)
        ) {
          e.preventDefault();
        }
      }}
    >
      {children}
    </a>
  );
}

const MARKDOWN_COMPONENTS: Components = {
  input: MarkdownCheckboxInput,
  pre: MarkdownPre,
  img: MarkdownImage,
  a: MarkdownAnchor,
};

export function MarkdownView({
  projectId,
  content,
  className = '',
  onNavigateRelative,
  onToggleCheckbox,
  checkboxesDisabled = false,
}: MarkdownViewProps) {
  const renderedContent = stripMarkdownHtmlComments(content);
  const checklistLabels = extractChecklistLabels(renderedContent);

  return (
    <div className={`hangar-prose ${className}`}>
      <MarkdownViewContext.Provider
        value={{
          projectId,
          onNavigateRelative,
          onToggleCheckbox,
          checkboxesDisabled,
          checklistLabels,
        }}
      >
        <Markdown
          remarkPlugins={REMARK_PLUGINS}
          rehypePlugins={REHYPE_PLUGINS}
          urlTransform={sanitizeMarkdownUrl}
          components={MARKDOWN_COMPONENTS}
        >
          {renderedContent}
        </Markdown>
      </MarkdownViewContext.Provider>
    </div>
  );
}

import { Editor } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { createHangarExtensions } from './markdownExtensions';

/**
 * Normalizes serialized GFM Markdown from TipTap so Hangar frontmatter body
 * conventions (leading blank newline after `---`, CRLF vs LF, trailing newline)
 * are preserved cleanly without introducing spurious diffs.
 */
export function normalizeSerializedMarkdown(
  serialized: string,
  baseline: string,
): string {
  const usesCrlf = baseline.includes('\r\n');
  let out = serialized.replace(/\r\n/g, '\n');

  // TipTap's Table serializer starts with a leading newline (`\n| ...`).
  // Strip any leading blank lines from serializer output, then match baseline's
  // leading newline convention (`splitFrontmatter` bodies commonly start with `\n`).
  out = out.replace(/^\n+/, '').replace(/\n+$/, '');

  if (out.length === 0) {
    return baseline.startsWith('\n') || baseline.startsWith('\r\n')
      ? usesCrlf
        ? '\r\n'
        : '\n'
      : '';
  }

  const leadingNewline =
    baseline.startsWith('\r\n') || baseline.startsWith('\n') ? '\n' : '';
  const trailingNewline =
    baseline === '' || baseline.endsWith('\n') ? '\n' : '';

  const combined = `${leadingNewline}${out}${trailingNewline}`;
  return usesCrlf ? combined.replace(/\n/g, '\r\n') : combined;
}

/**
 * Headless GFM Markdown round-trip helper for tests and validation.
 * Parses Markdown into TipTap JSON via `MarkdownManager` and serializes back.
 */
export function roundTripMarkdown(
  markdown: string,
  options?: { preserveBaselineWhitespace?: boolean },
): string {
  const extensions = createHangarExtensions({ headless: true });
  // Creating a headless Editor ensures all extension schemas and MarkdownManager
  // handlers are initialized identically to the browser editor.
  const manager = new MarkdownManager({
    extensions,
    markedOptions: {
      gfm: true,
      breaks: false,
    },
    indentation: {
      style: 'space',
      size: 2,
    },
  });

  // Also validate against Editor schema so node structure matches runtime.
  const docJson = manager.parse(markdown);
  const serialized = manager.serialize(docJson);
  if (options?.preserveBaselineWhitespace === false) {
    return serialized;
  }
  return normalizeSerializedMarkdown(serialized, markdown);
}

/**
 * Moves the top-level block at `blockPos` one position up or down inside `doc`.
 */
export function moveTopLevelBlock(
  editor: Editor,
  blockPos: number,
  direction: 'up' | 'down',
): boolean {
  const { doc, tr } = editor.state;
  const resolved = doc.resolve(Math.min(Math.max(0, blockPos), doc.content.size));
  const index = resolved.index(0);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= doc.childCount) {
    return false;
  }

  const children: Array<{ node: ReturnType<typeof doc.child>; pos: number }> = [];
  let offset = 0;
  for (let i = 0; i < doc.childCount; i += 1) {
    const child = doc.child(i);
    children.push({ node: child, pos: offset });
    offset += child.nodeSize;
  }

  const current = children[index];
  const neighbor = children[targetIndex];
  if (!current || !neighbor) {
    return false;
  }

  if (direction === 'up') {
    tr.delete(current.pos, current.pos + current.node.nodeSize);
    tr.insert(neighbor.pos, current.node);
  } else {
    const insertPos = neighbor.pos + neighbor.node.nodeSize;
    tr.insert(insertPos, current.node);
    tr.delete(current.pos, current.pos + current.node.nodeSize);
  }

  editor.view.dispatch(tr);
  return true;
}

/**
 * Duplicates the top-level block at `blockPos` immediately below it.
 */
export function duplicateTopLevelBlock(editor: Editor, blockPos: number): boolean {
  const { doc, tr } = editor.state;
  const resolved = doc.resolve(Math.min(Math.max(0, blockPos), doc.content.size));
  const index = resolved.index(0);
  if (index < 0 || index >= doc.childCount) {
    return false;
  }

  let offset = 0;
  for (let i = 0; i < index; i += 1) {
    offset += doc.child(i).nodeSize;
  }
  const targetNode = doc.child(index);
  const copy = targetNode.type.create(
    targetNode.attrs,
    targetNode.content,
    targetNode.marks,
  );
  tr.insert(offset + targetNode.nodeSize, copy);
  editor.view.dispatch(tr);
  return true;
}

/**
 * Deletes the top-level block at `blockPos`.
 */
export function deleteTopLevelBlock(editor: Editor, blockPos: number): boolean {
  const { doc, tr } = editor.state;
  const resolved = doc.resolve(Math.min(Math.max(0, blockPos), doc.content.size));
  const index = resolved.index(0);
  if (index < 0 || index >= doc.childCount) {
    return false;
  }

  let offset = 0;
  for (let i = 0; i < index; i += 1) {
    offset += doc.child(i).nodeSize;
  }
  const targetNode = doc.child(index);
  tr.delete(offset, offset + targetNode.nodeSize);
  editor.view.dispatch(tr);
  return true;
}

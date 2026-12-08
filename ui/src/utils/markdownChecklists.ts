import { splitFrontmatter } from './frontmatter';

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const TASK_LIST_LINE_RE =
  /^((?:[ \t]*>[ \t]?)*[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])(\][ \t]+\S.*)$/;

interface ParsedLine {
  text: string;
  eol: string;
}

interface ScannedCheckbox {
  lineIndex: number;
  markerCharIndex: number;
  checked: boolean;
  label: string;
}

function splitLinesPreservingEol(input: string): ParsedLine[] {
  const lines: ParsedLine[] = [];
  let pos = 0;
  while (pos <= input.length) {
    const lfIdx = input.indexOf('\n', pos);
    if (lfIdx === -1) {
      lines.push({ text: input.slice(pos), eol: '' });
      break;
    }
    const hasCr = lfIdx > pos && input[lfIdx - 1] === '\r';
    const textEnd = hasCr ? lfIdx - 1 : lfIdx;
    lines.push({
      text: input.slice(pos, textEnd),
      eol: hasCr ? '\r\n' : '\n',
    });
    pos = lfIdx + 1;
    if (pos === input.length) {
      lines.push({ text: '', eol: '' });
      break;
    }
  }
  return lines;
}

function stripInlineMarkdownForLabel(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__|~~)(.*?)\1/g, '$2')
    .replace(/(^|\s)([*_])(?=\S)(.+?)(?<=\S)\2(?=$|\s|[.,!?;:])/g, '$1$3')
    .replace(/\s+/g, ' ')
    .trim();
}

function scanCheckboxes(body: string): {
  lines: ParsedLine[];
  items: ScannedCheckbox[];
} {
  const lines = splitLinesPreservingEol(body);
  const items: ScannedCheckbox[] = [];
  let activeFence: { char: string; len: number } | null = null;
  let inHtmlComment = false;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineText = lines[lineIndex]!.text;

    if (!inHtmlComment) {
      const fenceMatch = FENCE_RE.exec(lineText);
      if (fenceMatch?.[1]) {
        const marker = fenceMatch[1];
        const char = marker[0]!;
        if (!activeFence) {
          activeFence = { char, len: marker.length };
          continue;
        }
        if (
          activeFence.char === char &&
          marker.length >= activeFence.len &&
          lineText.slice(fenceMatch[0].length).trim() === ''
        ) {
          activeFence = null;
          continue;
        }
      }
      if (activeFence) {
        continue;
      }
    }

    let pos = 0;
    let cleaned = '';
    const sourceIndices: number[] = [];

    while (pos < lineText.length) {
      if (inHtmlComment) {
        const endIdx = lineText.indexOf('-->', pos);
        if (endIdx === -1) {
          pos = lineText.length;
          break;
        }
        inHtmlComment = false;
        pos = endIdx + 3;
      } else {
        const startIdx = lineText.indexOf('<!--', pos);
        if (startIdx === -1) {
          for (let i = pos; i < lineText.length; i += 1) {
            cleaned += lineText[i]!;
            sourceIndices.push(i);
          }
          pos = lineText.length;
          break;
        }
        for (let i = pos; i < startIdx; i += 1) {
          cleaned += lineText[i]!;
          sourceIndices.push(i);
        }
        const afterStart = startIdx + 4;
        const endIdx = lineText.indexOf('-->', afterStart);
        if (endIdx === -1) {
          inHtmlComment = true;
          pos = lineText.length;
        } else {
          pos = endIdx + 3;
        }
      }
    }

    const match = TASK_LIST_LINE_RE.exec(cleaned);
    if (!match) {
      continue;
    }

    const prefix = match[1]!;
    const markerChar = match[2]!;
    const rest = match[3]!;
    const markerCharIndex = sourceIndices[prefix.length];
    if (markerCharIndex === undefined) {
      continue;
    }

    items.push({
      lineIndex,
      markerCharIndex,
      checked: markerChar.toLowerCase() === 'x',
      label: stripInlineMarkdownForLabel(rest.slice(1)),
    });
  }

  return { lines, items };
}

export interface ToggleMarkdownCheckboxResult {
  content: string;
  changed: boolean;
  nextChecked: boolean;
}

/**
 * Toggles the 0-based GFM task-list checkbox in Markdown outside fenced code
 * blocks, HTML comments, and leading YAML frontmatter while preserving exact
 * formatting and line endings.
 */
export function toggleMarkdownCheckbox(
  markdown: string,
  checkboxIndex: number,
  nextChecked?: boolean,
): ToggleMarkdownCheckboxResult {
  if (!Number.isInteger(checkboxIndex) || checkboxIndex < 0) {
    return { content: markdown, changed: false, nextChecked: false };
  }

  const split = splitFrontmatter(markdown);
  const frontmatterPrefix = split
    ? markdown.slice(0, markdown.length - split.body.length)
    : '';
  const body = split ? split.body : markdown;

  const { lines, items } = scanCheckboxes(body);
  const target = items[checkboxIndex];
  if (!target) {
    return { content: markdown, changed: false, nextChecked: false };
  }

  const resolvedNext =
    nextChecked !== undefined ? nextChecked : !target.checked;
  const line = lines[target.lineIndex]!;
  const nextMarker = resolvedNext ? 'x' : ' ';
  const currentMarker = line.text[target.markerCharIndex];
  if (
    (resolvedNext && (currentMarker === 'x' || currentMarker === 'X')) ||
    (!resolvedNext && currentMarker === ' ')
  ) {
    return { content: markdown, changed: false, nextChecked: resolvedNext };
  }

  const updatedLineText =
    line.text.slice(0, target.markerCharIndex) +
    nextMarker +
    line.text.slice(target.markerCharIndex + 1);
  lines[target.lineIndex] = { ...line, text: updatedLineText };

  const nextBody = lines.map((entry) => entry.text + entry.eol).join('');
  return {
    content: frontmatterPrefix + nextBody,
    changed: true,
    nextChecked: resolvedNext,
  };
}

/**
 * Extracts accessible plain-text labels for GFM task-list checkboxes in the
 * exact 0-based order rendered by `MarkdownView`.
 */
export function extractChecklistLabels(markdown: string): string[] {
  const split = splitFrontmatter(markdown);
  const body = split ? split.body : markdown;
  return scanCheckboxes(body).items.map((item) => item.label);
}

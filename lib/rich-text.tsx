import { Fragment, type ReactNode } from "react";

/**
 * Renders a translated string that contains simple tags, e.g.
 * `"Accept the <terms>terms</terms>"` with `{ terms: (t) => <Link>{t}</Link> }`.
 * Unknown tags are rendered as plain text. Tags cannot be nested.
 */
export function renderTags(
  template: string,
  tags: Record<string, (text: string) => ReactNode>
): ReactNode {
  const parts: ReactNode[] = [];
  const re = /<(\w+)>(.*?)<\/\1>/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(template))) {
    if (match.index > last) parts.push(template.slice(last, match.index));
    const render = tags[match[1]];
    parts.push(
      <Fragment key={match.index}>{render ? render(match[2]) : match[2]}</Fragment>
    );
    last = re.lastIndex;
  }
  if (last < template.length) parts.push(template.slice(last));
  return parts;
}

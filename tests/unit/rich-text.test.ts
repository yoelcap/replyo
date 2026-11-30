import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { renderTags } from "@/lib/rich-text";

/** Flattens the rendered parts to text, marking rendered tags as [tag:text]. */
function flat(nodes: unknown): string {
  return (nodes as unknown[])
    .map((n) => (isValidElement(n) ? String((n as ReactElement<{ children: unknown }>).props.children) : String(n)))
    .join("");
}

describe("renderTags", () => {
  const tags = {
    terms: (t: string) => `[terms:${t}]`,
    privacy: (t: string) => `[privacy:${t}]`,
  };

  it("renders known tags with their callback and keeps the text around them", () => {
    const out = renderTags("Accept the <terms>Terms</terms> and the <privacy>Policy</privacy>.", tags);
    expect(flat(out)).toBe("Accept the [terms:Terms] and the [privacy:Policy].");
  });

  it("renders unknown tags as plain text", () => {
    expect(flat(renderTags("a <b>bold</b> c", tags))).toBe("a bold c");
  });

  it("returns the string unchanged when there are no tags", () => {
    expect(flat(renderTags("plain", tags))).toBe("plain");
  });
});

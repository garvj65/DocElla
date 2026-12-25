import { describe, expect, it } from "vitest";

import { matchValue } from "../src/generic-extraction/value-matching.js";

const lost = "\uFFFD";

describe("matching text with unreadable characters", () => {
  it("recognises words whose vowel signs or joined letters are missing", () => {
    expect(matchValue("text", "किराना भंडार", `${lost}कराना भंडार`, undefined)).toBe("partial");
    expect(matchValue("text", "राम प्रसाद शर्मा", `राम प्रसाद शमा${lost}`, undefined)).toBe(
      "partial",
    );
    expect(matchValue("text", "ग्राहक", `${lost}ाहक: राम`, undefined)).toBe("partial");
  });

  it("does not accept a different word just because a character is missing", () => {
    expect(matchValue("text", "मोहन", `सोहन${lost}`, undefined)).toBe("none");
    expect(matchValue("text", "सीता देवी", `${lost}ता देवी जी`, undefined)).toBe("partial");
    expect(matchValue("text", "गीता वर्मा", "सीता वर्मा", undefined)).toBe("none");
  });

  it("points at a date whose month name is damaged", () => {
    expect(matchValue("date", "2026-12-15", `१५ ${lost}दसंबर २०२६`, undefined)).toBe("partial");
    expect(matchValue("date", "2026-12-16", `१५ ${lost}दसंबर २०२६`, undefined)).toBe("none");
  });
});

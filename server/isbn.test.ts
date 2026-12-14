import { describe, expect, it } from "vitest";
import {
  canonicalizeIsbn,
  isbn10ToIsbn13,
  isValidIsbn10,
  isValidIsbn13,
  normalizeIsbnInput,
} from "./isbn.js";

describe("normalizeIsbnInput", () => {
  it("strips hyphens and spaces and uppercases check characters", () => {
    expect(normalizeIsbnInput(" 978-0-14- 044913-6 ")).toBe("9780140449136");
    expect(normalizeIsbnInput("0-8044-2957-x")).toBe("080442957X");
  });
});

describe("isValidIsbn13", () => {
  it("accepts valid ISBN-13 checksums", () => {
    expect(isValidIsbn13("9780140449136")).toBe(true); // The Odyssey
    expect(isValidIsbn13("9780441172719")).toBe(true); // Dune
  });

  it("rejects broken checksums and wrong lengths", () => {
    expect(isValidIsbn13("9780140449137")).toBe(false);
    expect(isValidIsbn13("0306406152")).toBe(false); // an ISBN-10, not 13 digits
    expect(isValidIsbn13("12345")).toBe(false);
    expect(isValidIsbn13("978014044913A")).toBe(false);
  });
});

describe("isValidIsbn10", () => {
  it("accepts valid ISBN-10s including a trailing X", () => {
    expect(isValidIsbn10("0306406152")).toBe(true);
    expect(isValidIsbn10("080442957X")).toBe(true);
  });

  it("rejects broken checksums and wrong lengths", () => {
    expect(isValidIsbn10("0306406153")).toBe(false);
    expect(isValidIsbn10("030640615")).toBe(false);
    expect(isValidIsbn10("030640615XX")).toBe(false);
  });
});

describe("isbn10ToIsbn13", () => {
  it("converts to the canonical ISBN-13 form", () => {
    expect(isbn10ToIsbn13("0306406152")).toBe("9780306406157");
    expect(isbn10ToIsbn13("080442957X")).toBe("9780804429573");
  });
});

describe("canonicalizeIsbn", () => {
  it("passes a valid ISBN-13 through, tolerating hyphens and spaces", () => {
    expect(canonicalizeIsbn("978-0-14-044913-6")).toBe("9780140449136");
    expect(canonicalizeIsbn("9780140449136")).toBe("9780140449136");
  });

  it("normalizes a valid ISBN-10 to its ISBN-13 form", () => {
    expect(canonicalizeIsbn("0-306-40615-2")).toBe("9780306406157");
    expect(canonicalizeIsbn("080442957X")).toBe("9780804429573");
  });

  it("rejects broken checksums before anything else", () => {
    expect(canonicalizeIsbn("9780140449137")).toBeNull();
    expect(canonicalizeIsbn("0306406153")).toBeNull();
  });

  it("rejects inputs that are not ten or thirteen digits", () => {
    expect(canonicalizeIsbn("12345")).toBeNull();
    expect(canonicalizeIsbn("")).toBeNull();
    expect(canonicalizeIsbn("not-an-isbn")).toBeNull();
  });
});
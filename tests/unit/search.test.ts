import { describe, expect, it } from "vitest";
import { parseQuery } from "@/lib/search";

describe("parseQuery", () => {
  it("достаёт бюджет и основы слов", () => {
    const r = parseQuery("Маме на юбилей, нежное, до 3 000 ₽");
    expect(r.maxRub).toBe(3000);
    expect(r.stems).toEqual(["мам", "юбил", "нежн"]);
  });
  it("приводит множественное число к основе", () => {
    expect(parseQuery("розы").stems).toEqual(["роз"]);
    expect(parseQuery("тюльпаны").stems).toEqual(["тюльпа"]);
  });
  it("пустой запрос", () => {
    expect(parseQuery("  ")).toEqual({ stems: [], maxRub: undefined });
  });
});

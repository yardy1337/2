/**
 * Страховка от ТЗ §21 тест 12: каждая серверная функция админки обязана проверять сотрудника.
 * Статический анализ исходников: в каждом блоке `async function` с "use server" (или в файле
 * с директивой "use server" на верхнем уровне) должен быть вызов requireStaff(...).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

const ALLOWED = new Set(["logout"]); // выход не требует прав
const files = walk(join(__dirname, "../../src/app/admin")).filter((f) => !f.includes("/login/"));

describe("серверные действия админки проверяют доступ", () => {
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const fileLevel = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use server["']/.test(src);
    const starts = [...src.matchAll(/(export\s+)?async\s+function\s+(\w+)/g)];
    starts.forEach((m, i) => {
      const chunk = src.slice(m.index, starts[i + 1]?.index ?? src.length);
      const exported = !!m[1];
      const isAction = (fileLevel && exported) || /^[^{]*\{\s*["']use server["']/.test(chunk);
      if (!isAction || ALLOWED.has(m[2])) return;
      it(`${file.split("src/app/")[1]} → ${m[2]}`, () => {
        expect(chunk).toMatch(/requireStaff\(/);
      });
    });
  }
  it("найдены файлы админки", () => expect(files.length).toBeGreaterThan(5));
});

import { describe, expect, test } from "bun:test";
import { GET } from "../src/routes/sitemap.xml/+server";

describe("sitemap.xml", () => {
  test("serves every public page built from the live catalog", async () => {
    const res = await GET({
      url: new URL("https://example.test/sitemap.xml"),
    } as never);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();
    for (const page of [
      "/",
      "/lessons",
      "/about",
      "/setup/build",
      "/dashboard",
    ]) {
      expect(xml).toContain(`<loc>https://example.test${page}</loc>`);
    }
    for (const track of ["dart", "go", "rust", "python"]) {
      expect(xml).toContain(`<loc>https://example.test/${track}</loc>`);
      expect(xml).toContain(`/learn/${track}/`);
    }
    expect(xml).toContain("/concepts/");
    expect(xml).not.toContain("/preview/");
  });
});

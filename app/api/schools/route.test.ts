import { afterEach, describe, expect, it, vi } from "vitest";
import getSupabaseServerClient from "../../lib/supabaseServer";
import { GET } from "./route";

vi.mock("../../lib/supabaseServer", () => ({ default: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function mockSchoolPages(pages: Array<{ data: Array<{ id: number; name: string; city: string }> | null; error: { message: string } | null }>) {
  const range = vi.fn();
  for (const page of pages) range.mockResolvedValueOnce(page);
  const query = { select: vi.fn(), order: vi.fn(), range };
  query.select.mockReturnValue(query);
  query.order.mockReturnValue(query);
  vi.mocked(getSupabaseServerClient).mockReturnValue({ from: vi.fn().mockReturnValue(query) } as never);
  return range;
}

describe("GET /api/schools", () => {
  it("returns all database pages, including schools beyond the first 1000", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({ id: index + 1, name: `School ${index}`, city: "Auckland" }));
    const range = mockSchoolPages([
      { data: firstPage, error: null },
      { data: [{ id: 1001, name: "Last School", city: "Dunedin" }], error: null },
    ]);

    const response = await GET();
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.schools).toHaveLength(1001);
    expect(result.schools[1000]).toEqual({ id: 1001, name: "Last School", city: "Dunedin" });
    expect(range).toHaveBeenNthCalledWith(2, 1000, 1999);
  });

  it("reports database failures without returning a partial list", async () => {
    mockSchoolPages([
      { data: Array.from({ length: 1000 }, (_, index) => ({ id: index, name: "School", city: "" })), error: null },
      { data: null, error: { message: "Database unavailable" } },
    ]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET();
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("Other / homeschool");
  });

  it("reports an unpopulated list", async () => {
    mockSchoolPages([{ data: [], error: null }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await GET()).status).toBe(503);
  });
});

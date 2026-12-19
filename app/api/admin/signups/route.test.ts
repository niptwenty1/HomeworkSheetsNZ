import { beforeEach, describe, expect, it, vi } from "vitest";
import { getServerSession } from "next-auth/next";
import getSupabaseServerClient from "../../../lib/supabaseServer";
import { GET } from "./route";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("../../../lib/adminAuth", () => ({
  authOptions: {},
  isAdminEmail: (email: string) => email === "admin@example.com",
}));
vi.mock("../../../lib/supabaseServer", () => ({ default: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getServerSession).mockResolvedValue({ user: { email: "admin@example.com" }, expires: "" });
});

describe("GET /api/admin/signups", () => {
  it("rejects unauthenticated requests", async () => {
    vi.mocked(getServerSession).mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(getSupabaseServerClient).not.toHaveBeenCalled();
  });

  it("reports a signup page failure instead of returning incomplete counts", async () => {
    const signupQuery = {
      select: vi.fn(),
      order: vi.fn(),
      range: vi.fn()
        .mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, index) => ({ id: index + 1 })), error: null })
        .mockResolvedValueOnce({ data: null, error: { message: "Database unavailable" } }),
    };
    signupQuery.select.mockReturnValue(signupQuery);
    signupQuery.order.mockReturnValue(signupQuery);
    vi.mocked(getSupabaseServerClient).mockReturnValue({ from: () => signupQuery } as never);

    const response = await GET();
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, error: "Database unavailable" });
  });

  it("loads every page of signups and batches activity without duplicating shared emails", async () => {
    const signups = Array.from({ length: 1001 }, (_, index) => ({
      id: index + 1,
      email: index === 1000 ? "student0@example.com" : `student${index}@example.com`,
      school: index === 1000 ? null : "Example School",
    }));
    const selectSignups = vi.fn();
    const signupRanges = vi.fn((from: number, to: number) => Promise.resolve({
      data: signups.slice(from, to + 1), error: null,
    }));
    const signupQuery = { select: selectSignups, order: vi.fn(), range: signupRanges };
    selectSignups.mockReturnValue(signupQuery);
    signupQuery.order.mockReturnValue(signupQuery);
    const activityBatches: string[][] = [];
    const from = vi.fn((table: string) => {
      if (table === "signups") return signupQuery;
      return {
        select: () => ({
          in: (_column: string, emails: string[]) => {
            if (table === "sent_emails") activityBatches.push(emails);
            return {
              range: () => Promise.resolve({
                data: table === "sent_emails" && emails.includes("student0@example.com")
                  ? [{ email: "student0@example.com", date: "2026-08-24", status: "sent" }]
                  : [],
                error: null,
              }),
            };
          },
        }),
      };
    });
    vi.mocked(getSupabaseServerClient).mockReturnValue({ from } as never);

    const response = await GET();
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(selectSignups.mock.calls[0][0]).toContain("school");
    expect(signupRanges).toHaveBeenCalledTimes(2);
    expect(result.signups).toHaveLength(1001);
    expect(result.signups[1000]).toMatchObject({ school: null, activity: { receivedCount: 1 } });
    expect(activityBatches).toHaveLength(10);
    expect(activityBatches.flat().filter((email) => email === "student0@example.com")).toHaveLength(1);
  });
});

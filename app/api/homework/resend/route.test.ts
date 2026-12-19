import { beforeEach, describe, expect, it, vi } from "vitest";
import { getServerSession } from "next-auth/next";
import { flagStudentForResend } from "../../../lib/supabaseHomeworkData";
import { POST } from "./route";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("../../../lib/adminAuth", () => ({
  authOptions: {},
  isAdminEmail: (email: string) => email === "admin@example.com",
}));
vi.mock("../../../lib/supabaseHomeworkData", () => ({ flagStudentForResend: vi.fn() }));

function request() {
  return new Request("http://localhost/api/homework/resend", {
    method: "POST",
    headers: { "content-type": "application/json", "x-homework-signup-key": "public-key" },
    body: JSON.stringify({ email: "family@example.com", date: "2026-08-24" }),
  });
}

beforeEach(() => vi.clearAllMocks());

describe("POST /api/homework/resend", () => {
  it.each([null, { user: { email: "other@example.com" } }])(
    "rejects a public signup key without an admin session",
    async (session) => {
      vi.mocked(getServerSession).mockResolvedValue(session);
      expect((await POST(request())).status).toBe(401);
      expect(flagStudentForResend).not.toHaveBeenCalled();
    },
  );

  it("allows an authenticated admin to queue a resend", async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { email: "admin@example.com" }, expires: "" });
    expect((await POST(request())).status).toBe(200);
    expect(flagStudentForResend).toHaveBeenCalledWith({
      email: ["family@example.com"], date: "2026-08-24", reason: null,
    });
  });
});

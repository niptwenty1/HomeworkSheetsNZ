import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as sendHomework, POST as postSendHomework } from "./send-homework/route";
import { GET as generateWeekly, POST as postGenerateWeekly } from "./generate-weekly/route";
import { POST as processResends } from "./process-resends/route";
import { isAuthorizedCronRequest } from "../../lib/cronAuth";
import { getStudentsMarkedForResend, getSupabaseStudents } from "../../lib/supabaseHomeworkData";

vi.mock("../../lib/supabaseHomeworkData", () => ({
  getStudentsMarkedForResend: vi.fn(),
  getSupabaseHomeworkForDate: vi.fn(),
  getSupabaseStudents: vi.fn(),
  logSentEmail: vi.fn(),
  getSupabaseCurriculumContent: vi.fn(),
  getSupabaseRecentHomeworkTopics: vi.fn(),
  getStudentById: vi.fn(),
  clearResendFlagById: vi.fn(),
}));
vi.mock("../../lib/cronSummaryEmail", () => ({ sendCronSummaryEmail: vi.fn() }));
vi.mock("../../lib/email", () => ({ default: vi.fn(), sendHomeworkEmail: vi.fn() }));
vi.mock("../../lib/homeworkGeneration", () => ({ generateWeeklyHomeworkWithUsage: vi.fn() }));
vi.mock("../../lib/supabaseServer", () => ({ default: vi.fn() }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "test-secret");
  vi.clearAllMocks();
  vi.mocked(getStudentsMarkedForResend).mockResolvedValue([]);
  vi.mocked(getSupabaseStudents).mockResolvedValue([]);
});

afterEach(() => vi.unstubAllEnvs());

describe("cron authorization", () => {
  it.each([
    ["send-homework GET", sendHomework],
    ["send-homework POST", postSendHomework],
    ["generate-weekly GET", generateWeekly],
    ["generate-weekly POST", postGenerateWeekly],
    ["process-resends", processResends],
  ])("%s rejects spoofed scheduler headers", async (_name, handler) => {
    const response = await handler(new Request("http://localhost/api/cron/test", {
      headers: {
        "user-agent": "vercel-cron/1.0",
        "x-vercel-cron": "1",
        "x-vercel-cron-schedule": "* * * * *",
      },
    }));

    expect(response.status).toBe(401);
  });

  it.each([
    [{ authorization: "Bearer test-secret" }, true],
    [{ "x-cron-secret": "test-secret" }, true],
    [{ authorization: "Bearer wrong" }, false],
    [{ "x-cron-secret": "wrong" }, false],
    [{ authorization: "test-secret" }, false],
  ])("validates credentials %j", (headers, expected) => {
    expect(isAuthorizedCronRequest(new Request("http://localhost", { headers }))).toBe(expected);
  });

  it("fails closed when the secret is missing", () => {
    vi.stubEnv("CRON_SECRET", "");
    expect(isAuthorizedCronRequest(new Request("http://localhost", {
      headers: { authorization: "Bearer test-secret" },
    }))).toBe(false);
  });

  it("accepts Vercel's bearer authorization at the resend processor", async () => {
    const response = await processResends(new Request("http://localhost", {
      method: "POST",
      headers: { authorization: "Bearer test-secret" },
    }));
    expect(response.status).toBe(200);
    expect(getStudentsMarkedForResend).toHaveBeenCalledOnce();
  });

  it.each([
    ["send-homework", sendHomework, "?date=2026-08-25"],
    ["generate-weekly", generateWeekly, "?referenceDate=2026-08-24"],
  ])("accepts Vercel's bearer authorization at %s", async (_name, handler, query) => {
    const response = await handler(new Request(`http://localhost/api/cron/test${query}`, {
      headers: { authorization: "Bearer test-secret" },
    }));
    expect(response.status).toBe(200);
  });
});

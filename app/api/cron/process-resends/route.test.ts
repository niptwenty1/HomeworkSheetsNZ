import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getServerSession } from "next-auth/next";
import { POST as adminProcess } from "../../admin/process-resends/route";
import { POST as cronProcess } from "./route";
import {
  clearResendFlagById,
  getStudentById,
  getStudentsMarkedForResend,
  getSupabaseHomeworkForDate,
} from "../../../lib/supabaseHomeworkData";
import sendHomeworkEmail from "../../../lib/email";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("../../../lib/adminAuth", () => ({ authOptions: {}, isAdminEmail: () => true }));
vi.mock("../../../lib/supabaseHomeworkData", () => ({
  clearResendFlagById: vi.fn(),
  getStudentById: vi.fn(),
  getStudentsMarkedForResend: vi.fn(),
  getSupabaseHomeworkForDate: vi.fn(),
  logSentEmail: vi.fn(),
}));
vi.mock("../../../lib/email", () => ({ default: vi.fn() }));
vi.mock("../../../lib/cronSummaryEmail", () => ({ sendCronSummaryEmail: vi.fn() }));
vi.mock("../../../lib/homeworkEmail", () => ({
  buildHomeworkEmailPayload: vi.fn(() => ({ subject: "Homework", html: "<p>Homework</p>" })),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "test-secret");
  vi.mocked(getServerSession).mockResolvedValue({ user: { email: "admin@example.com" }, expires: "" });
  vi.mocked(getStudentsMarkedForResend).mockResolvedValue([
    { id: 1, child_name: "Student", email: "family@example.com", year_level: "5", days: "Monday", resend_date: "2026-08-24", resend_reason: null },
  ]);
  vi.mocked(getSupabaseHomeworkForDate).mockResolvedValue([{
    date: "2026-08-24", day: "Monday", year_level: "5",
    maths_topic: "", maths_instructions: "", maths_questions: [], maths_word_problem: "",
    reading_title: "", reading_text: "", reading_questions: [],
    writing_type: "", writing_prompt: "", writing_word_count: "",
    grammar_topic: "", grammar_instruction: "", grammar_exercise: "",
  }]);
  vi.mocked(sendHomeworkEmail).mockResolvedValue({ ok: true, status: 200, body: {}, provider: "brevo" });
});

afterEach(() => vi.unstubAllEnvs());

describe.each([
  ["admin", () => adminProcess()],
  ["cron", () => cronProcess(new Request("http://localhost", {
    method: "POST", headers: { authorization: "Bearer test-secret" },
  }))],
])("%s resend processor", (_name, process) => {
  it("does not send to an unverified parent", async () => {
    vi.mocked(getStudentById).mockResolvedValue({
      child_name: "Student", email: "family@example.com", year_level: "5", days: "Monday", parent_email_verified_at: null,
    });
    const response = await process();
    expect((await response.json()).results[0].status).toBe("parent-email-unverified");
    expect(sendHomeworkEmail).not.toHaveBeenCalled();
    expect(clearResendFlagById).toHaveBeenCalledWith(1);
  });

  it("sends to a verified parent", async () => {
    vi.mocked(getStudentById).mockResolvedValue({
      child_name: "Student", email: "family@example.com", year_level: "5", days: "Monday", parent_email_verified_at: "2026-08-01",
    });
    const response = await process();
    expect((await response.json()).results[0].status).toBe("sent");
    expect(sendHomeworkEmail).toHaveBeenCalledOnce();
  });
});

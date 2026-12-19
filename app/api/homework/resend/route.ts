import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions, isAdminEmail } from "../../../lib/adminAuth";
import { flagStudentForResend } from "../../../lib/supabaseHomeworkData";

function normalizeEmailList(input: unknown): string[] {
  if (typeof input === "string") {
    return input
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
  }

  if (Array.isArray(input)) {
    return input
      .flatMap((value) => (typeof value === "string" ? value.split(",") : []))
      .map((value) => value.trim())
      .filter(Boolean);
  }

  return [];
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const emails = normalizeEmailList(body.emails ?? body.email);
  const date = body.date ? String(body.date) : null;
  const reason = body.reason ? String(body.reason) : null;

  if (emails.length === 0) {
    return NextResponse.json({ ok: false, error: "Missing email(s)" }, { status: 400 });
  }

  try {
    await flagStudentForResend({ email: emails, date: date || null, reason: reason || null });
    return NextResponse.json({ ok: true, count: emails.length, emails });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

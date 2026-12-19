import { createHash, timingSafeEqual } from "crypto";

export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[cron] CRON_SECRET is not configured");
    return false;
  }

  const authorization = request.headers.get("authorization");
  const bearerSecret = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  const suppliedSecrets = [bearerSecret, request.headers.get("x-cron-secret")];
  const expected = createHash("sha256").update(secret).digest();

  return suppliedSecrets.some((supplied) => {
    if (!supplied) return false;
    const actual = createHash("sha256").update(supplied).digest();
    return timingSafeEqual(actual, expected);
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";

import { getStaffApiUser } from "@/lib/auth-guards";

import { toNewsroomHttpError } from "./errors";

export async function authorizeStaffApi() {
  try {
    const user = await getStaffApiUser();
    if (user) return { user, response: null } as const;
    return {
      user: null,
      response: NextResponse.json(
        { ok: false, error: { code: "unauthorized", message: "Sign in with an admin or editor account to use newsroom tools." } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    } as const;
  } catch (error) {
    console.error("[api/admin] session check failed:", error instanceof Error ? error.message : "unknown error");
    return {
      user: null,
      response: NextResponse.json(
        { ok: false, error: { code: "auth_unavailable", message: "Could not verify the newsroom session. Retry shortly." } },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    } as const;
  }
}

export async function readJsonBody(request: NextRequest): Promise<{ value: unknown; response: null } | { value: null; response: NextResponse }> {
  try {
    return { value: await request.json(), response: null };
  } catch {
    return {
      value: null,
      response: NextResponse.json(
        { ok: false, error: { code: "bad_request", message: "Body must be valid JSON." } },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
}

export function validationError(error: ZodError): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "validation_error",
        message: error.issues.map((issue) => `${issue.path.join(".") || "request"}: ${issue.message}`).join("; "),
      },
    },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );
}

export function newsroomError(error: unknown, operation: string): NextResponse {
  const mapped = toNewsroomHttpError(error);
  if (mapped.status >= 500) {
    console.error(`[api/admin] ${operation} failed:`, error instanceof Error ? error.message : "unknown error");
  }
  return NextResponse.json(mapped.body, {
    status: mapped.status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function noStoreJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

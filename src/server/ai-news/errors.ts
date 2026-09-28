export class NewsroomServiceError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "NewsroomServiceError";
  }
}

export class ProviderUnavailableError extends NewsroomServiceError {
  constructor(provider: string, message: string, status = 502, options?: ErrorOptions) {
    super(message, `${provider}_unavailable`, status, undefined, options);
    this.name = "ProviderUnavailableError";
  }
}

export class ResearchUnavailableError extends NewsroomServiceError {
  constructor(message = "Research could not be completed because reliable sources were unavailable. No article was generated.") {
    super(message, "research_unavailable", 422);
    this.name = "ResearchUnavailableError";
  }
}

export class DuplicateStoryError extends NewsroomServiceError {
  constructor(candidate: { id: string; title: string; slug: string; status: string; summary: string }, confidence: number) {
    super(
      "A recent article may already cover this story. Review it before choosing to generate anyway.",
      "duplicate_story",
      409,
      { candidate, confidence },
    );
    this.name = "DuplicateStoryError";
  }
}

export class GenerationConflictError extends NewsroomServiceError {
  constructor(message = "This trend is already being generated or has an AI draft. Refresh the trend list.") {
    super(message, "generation_conflict", 409);
    this.name = "GenerationConflictError";
  }
}

export class NotFoundServiceError extends NewsroomServiceError {
  constructor(message: string) {
    super(message, "not_found", 404);
    this.name = "NotFoundServiceError";
  }
}

export function toNewsroomHttpError(error: unknown): {
  status: number;
  body: { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } };
} {
  if (error instanceof NewsroomServiceError) {
    return {
      status: error.status,
      body: {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
    };
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return {
      status: 504,
      body: { ok: false, error: { code: "provider_timeout", message: "The provider timed out. Retry shortly; no article was generated." } },
    };
  }
  return {
    status: 500,
    body: { ok: false, error: { code: "internal_error", message: "The newsroom request failed. Check server logs and try again." } },
  };
}

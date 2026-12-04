// src/lib/server/recommendations.ts
import { getSupabase } from "./supabase";
import type { locale } from "@/lib/i18n/locales";

export interface Recommendation {
    id: string;
    author_name: string;
    author_title?: string;
    author_company?: string;
    relationship?: string;
    body: string;
    locale: locale;
    created_at: string;
}

export interface RecommendationInput {
    authorName: string;
    authorTitle: string;
    authorCompany: string;
    relationship: string;
    body: string;
    consent: boolean;
}

export const RECOMMENDATION_LIMITS = {
    authorName: 120,
    authorTitle: 120,
    authorCompany: 120,
    relationship: 200,
    bodyMin: 20,
    bodyMax: 4000,
} as const;

// Tokens are 64 hex chars (32 random bytes). Rejecting anything else early
// avoids pointless database round trips for random URLs.
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isWellFormedToken(token: string | undefined): token is string {
    return typeof token === "string" && TOKEN_PATTERN.test(token);
}

/** Returns the invited person's name, or null if the link is invalid/used/expired. */
export async function getInviteRecipient(token: string): Promise<string | null> {
    if (!isWellFormedToken(token)) return null;

    const { data, error } = await getSupabase().rpc("get_recommendation_invite", {
        p_token: token,
    });

    if (error) throw new Error(`Supabase: ${error.message}`);

    const rows = (data ?? []) as { recipient_name: string }[];
    return rows[0]?.recipient_name ?? null;
}

export type ValidationError =
    | "authorName"
    | "authorTitle"
    | "authorCompany"
    | "relationship"
    | "body"
    | "consent";

export function readRecommendationForm(form: FormData): RecommendationInput {
    const text = (name: string) => String(form.get(name) ?? "").trim();

    return {
        authorName: text("author_name"),
        authorTitle: text("author_title"),
        authorCompany: text("author_company"),
        relationship: text("relationship"),
        body: text("body"),
        consent: form.get("consent") === "on",
    };
}

export function validateRecommendation(input: RecommendationInput): ValidationError[] {
    const errors: ValidationError[] = [];
    const L = RECOMMENDATION_LIMITS;

    if (!input.authorName || input.authorName.length > L.authorName) errors.push("authorName");
    if (input.authorTitle.length > L.authorTitle) errors.push("authorTitle");
    if (input.authorCompany.length > L.authorCompany) errors.push("authorCompany");
    if (input.relationship.length > L.relationship) errors.push("relationship");
    if (input.body.length < L.bodyMin || input.body.length > L.bodyMax) errors.push("body");
    if (!input.consent) errors.push("consent");

    return errors;
}

export type SubmitResult = "ok" | "invalid_invite" | "error";

export async function submitRecommendation(
    token: string,
    input: RecommendationInput,
    currentLocale: locale,
): Promise<SubmitResult> {
    if (!isWellFormedToken(token)) return "invalid_invite";

    const { error } = await getSupabase().rpc("submit_recommendation", {
        p_token: token,
        p_author_name: input.authorName,
        p_author_title: input.authorTitle,
        p_author_company: input.authorCompany,
        p_relationship: input.relationship,
        p_body: input.body,
        p_locale: currentLocale,
        p_consent: input.consent,
    });

    if (!error) return "ok";
    if (error.message.includes("invalid_invite")) return "invalid_invite";

    console.error("[recommendations] submit failed:", error.message);
    return "error";
}

export type RecommendationPageState =
    | { kind: "invalid" }
    | { kind: "sent" }
    | {
          kind: "form";
          recipientName: string;
          values: RecommendationInput;
          errors: ValidationError[];
          failed: boolean;
      };

const EMPTY_INPUT: RecommendationInput = {
    authorName: "",
    authorTitle: "",
    authorCompany: "",
    relationship: "",
    body: "",
    consent: false,
};

/**
 * Shared GET/POST handling for /[locale]/recommend/[token].
 * Must run in the page frontmatter so the headers are set before streaming.
 */
export async function handleRecommendationRequest(context: {
    params: Record<string, string | undefined>;
    request: Request;
    response: { status?: number; headers: Headers };
    currentLocale?: string;
}): Promise<RecommendationPageState> {
    const { headers } = context.response;
    headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Cache-Control", "no-store");

    const token = context.params.token ?? "";
    const currentLocale = (context.currentLocale === "de" ? "de" : "en") as locale;

    // Malformed tokens look like any unknown URL (middleware shows the 404 page).
    if (!isWellFormedToken(token)) {
        context.response.status = 404;
        return { kind: "invalid" };
    }

    // Real but used/expired/revoked links get a friendly explanation.
    const recipientName = await getInviteRecipient(token);
    if (!recipientName) {
        context.response.status = 410;
        return { kind: "invalid" };
    }

    if (context.request.method !== "POST") {
        return {
            kind: "form",
            recipientName,
            values: { ...EMPTY_INPUT, authorName: recipientName },
            errors: [],
            failed: false,
        };
    }

    const values = readRecommendationForm(await context.request.formData());
    const errors = validateRecommendation(values);

    if (errors.length > 0) {
        context.response.status = 422;
        return { kind: "form", recipientName, values, errors, failed: false };
    }

    const result = await submitRecommendation(token, values, currentLocale);

    if (result === "ok") return { kind: "sent" };
    if (result === "invalid_invite") {
        context.response.status = 410;
        return { kind: "invalid" };
    }

    context.response.status = 500;
    return { kind: "form", recipientName, values, errors: [], failed: true };
}

export async function getApprovedRecommendations(): Promise<Recommendation[]> {
    const { data, error } = await getSupabase()
        .from("recommendations")
        .select("id, author_name, author_title, author_company, relationship, body, locale, created_at")
        .order("created_at", { ascending: false });

    if (error) throw new Error(`Supabase: ${error.message}`);

    return ((data ?? []) as Record<string, unknown>[]).map(
        (row) =>
            Object.fromEntries(
                Object.entries(row).filter(([, value]) => value !== null),
            ) as unknown as Recommendation,
    );
}

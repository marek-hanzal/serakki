import {
	handleAuthProxyRequest,
	NEON_AUTH_SESSION_COOKIE_NAME,
	NEON_AUTH_SESSION_DATA_COOKIE_NAME,
	validateCookieConfig,
} from "@neondatabase/auth/server";
import { Clock, Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { HostedAuthError } from "../error/HostedAuthError";
import { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";
import type { HostedAuth } from "../type/HostedAuth";

// Managed Auth owns extra fields; only its verified identity and current session cross this boundary.
const SessionSchema = z.object({
	user: AuthenticatedUserSchema.extend({
		emailVerified: z.literal(true),
	}).strip(),
	session: z.object({
		userId: IdSchema,
		expiresAt: z.iso.datetime(),
	}),
});

export const createHostedAuthFx = Effect.fn("createHostedAuthFx")(function* ({
	authBaseUrl,
	cookieSecret,
	apiOrigin,
}: {
	readonly authBaseUrl: string | undefined;
	readonly cookieSecret: string | undefined;
	readonly apiOrigin: string | undefined;
}) {
	const configured = Boolean(authBaseUrl && cookieSecret && apiOrigin);
	if (configured)
		yield* Effect.try(() => {
			validateCookieConfig({
				secret: cookieSecret ?? "",
			});
			z.url().parse(authBaseUrl);
			z.url().parse(apiOrigin);
		});
	const proxyFx: HostedAuth["proxyFx"] = (path, request) =>
		Effect.gen(function* () {
			if (!configured)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			return yield* Effect.tryPromise({
				try: (signal) =>
					handleAuthProxyRequest({
						request: new Request(request, {
							signal: AbortSignal.any([
								signal,
								request.signal,
							]),
						}),
						path,
						baseUrl: authBaseUrl ?? "",
						cookieSecret: cookieSecret ?? "",
						sameSite: "lax",
					}),
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
		});
	const readManagedSessionFx = (request: Request, verifier?: string) =>
		Effect.gen(function* () {
			if (!configured)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			const url = new URL("/api/auth/session", apiOrigin);
			// Every protected request consults the current managed session, including revocation.
			url.searchParams.set("disableCookieCache", "true");
			let cookies = request.headers.get("cookie") ?? "";
			if (verifier !== undefined) {
				url.searchParams.set("neon_auth_session_verifier", verifier);
				// A verifier must establish its own account, never fall back to the browser's old session.
				cookies = cookies
					.split(";")
					.filter((cookie) => {
						const name = cookie.split("=", 1)[0]?.trim();
						return (
							name !== NEON_AUTH_SESSION_COOKIE_NAME &&
							name !== NEON_AUTH_SESSION_DATA_COOKIE_NAME
						);
					})
					.join(";");
			}
			const response = yield* proxyFx(
				"get-session",
				new Request(url, {
					headers: {
						Cookie: cookies,
						Origin: apiOrigin ?? "",
					},
					signal: request.signal,
				}),
			);
			if (!response.ok)
				return yield* Effect.fail(
					new HostedAuthError({
						reason:
							response.status === 401 || response.status === 403
								? "session"
								: "unavailable",
					}),
				);
			const candidate = yield* Effect.tryPromise({
				try: () => response.json(),
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
			const parsed = SessionSchema.safeParse(candidate);
			const now = yield* Clock.currentTimeMillis;
			if (
				!parsed.success ||
				parsed.data.session.userId !== parsed.data.user.id ||
				Date.parse(parsed.data.session.expiresAt) <= now
			) {
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "session",
					}),
				);
			}
			return {
				user: AuthenticatedUserSchema.parse({
					id: parsed.data.user.id,
					email: parsed.data.user.email,
				}),
				cookies: response.headers.getSetCookie(),
			};
		});
	const callbackFx: HostedAuth["callbackFx"] = ({ request, path, successUrl, errorUrl }) =>
		Effect.gen(function* () {
			if (!configured)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			const url = new URL(path, apiOrigin);
			url.search = new URL(request.url).search;
			const verifier = url.searchParams.get("neon_auth_session_verifier") ?? undefined;
			// Magic-link verifiers need no OAuth challenge. Managed Auth owns their one-time admission.
			const result = yield* readManagedSessionFx(request, verifier).pipe(Effect.result);
			let destination = errorUrl;
			if (result._tag === "Success") {
				url.searchParams.delete("neon_auth_session_verifier");
				destination = verifier === undefined ? successUrl : url.href;
			}
			const headers = new Headers({
				Location: destination,
				"Cache-Control": "no-store",
				"Referrer-Policy": "no-referrer",
			});
			if (result._tag === "Success")
				for (const cookie of result.success.cookies) headers.append("Set-Cookie", cookie);
			return new Response(null, {
				status: 302,
				headers,
			});
		});
	return {
		configured,
		proxyFx,
		readSessionFx: (request) => readManagedSessionFx(request),
		callbackFx,
	} satisfies HostedAuth;
});

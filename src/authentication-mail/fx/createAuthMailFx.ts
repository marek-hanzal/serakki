import { Clock, Effect } from "effect";
import { createRemoteJWKSet, customFetch, errors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { AuthMailError } from "../error/AuthMailError";
import { verifyNeonAuthMailFx } from "./verifyNeonAuthMailFx";
import type { AuthMail } from "../service/AuthMail";

const LinkSchema = z
	.object({
		url: z.url(),
	})
	.strip();
const headers = {
	"Cache-Control": "no-store",
	"Referrer-Policy": "no-referrer",
};
const escapeHtmlFn = (value: string): string =>
	value.replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[character] ?? character,
	);

/** Neon owns token admission; Resend owns deduplication and best-effort delivery. */
export const createAuthMailFx = Effect.fn("createAuthMailFx")(
	(options: {
		readonly authBaseUrl: string | undefined;
		readonly origin: string;
		readonly secret: string | undefined;
		readonly apiKey: string | undefined;
		readonly sender: string | undefined;
		readonly name: string | undefined;
		readonly callbackOrigins?: readonly string[];
		readonly fetchFn?: typeof fetch;
	}) =>
		Effect.sync(() => {
			const fetchFn = options.fetchFn ?? fetch;
			const authUrl = options.authBaseUrl ? new URL(options.authBaseUrl) : undefined;
			const key = new TextEncoder().encode(options.secret ?? "");
			const configured = Boolean(
				authUrl && key.length >= 32 && options.apiKey && options.sender && options.name,
			);
			const jwks =
				authUrl === undefined
					? undefined
					: createRemoteJWKSet(
							new URL(`${authUrl.href.replace(/\/$/, "")}/.well-known/jwks.json`),
							{
								timeoutDuration: 1500,
								[customFetch]: fetchFn,
							},
						);
			const admitLinkFx = (value: string) =>
				Effect.try({
					try: () => {
						const url = new URL(value);
						if (
							authUrl === undefined ||
							url.origin !== authUrl.origin ||
							url.pathname !==
								`${authUrl.pathname.replace(/\/$/, "")}/magic-link/verify` ||
							url.username ||
							url.password ||
							url.hash ||
							!url.searchParams.get("token")
						)
							throw new Error("Invalid managed link.");
						for (const name of [
							"callbackURL",
							"newUserCallbackURL",
							"errorCallbackURL",
						]) {
							const callback = url.searchParams.get(name);
							if (
								callback !== null &&
								![
									options.origin,
									...(options.callbackOrigins ?? []),
								].includes(new URL(callback).origin)
							)
								throw new Error("Invalid callback origin.");
						}
						const callback = new URL(url.searchParams.get("callbackURL") ?? "");
						if (
							![
								"/api/auth/callback",
								"/api/registration/callback",
							].includes(callback.pathname)
						)
							throw new Error("Invalid callback path.");
						return {
							url,
							registration: callback.pathname === "/api/registration/callback",
						};
					},
					catch: () =>
						new AuthMailError({
							reason: "link",
						}),
				});
			const handleWebhookFx: AuthMail["handleWebhookFx"] = (request) =>
				Effect.gen(function* () {
					if (!configured || jwks === undefined)
						return yield* Effect.fail(
							new AuthMailError({
								reason: "unavailable",
							}),
						);
					const event = yield* verifyNeonAuthMailFx({
						request,
						keyFn: jwks,
					});
					const now = yield* Clock.currentTimeMillis;
					const expires = Math.floor(Date.parse(event.event_data.expires_at) / 1000);
					if (expires * 1000 <= now)
						return yield* Effect.fail(
							new AuthMailError({
								reason: "link",
							}),
						);
					const { registration } = yield* admitLinkFx(event.event_data.link_url);
					// Stable claims make the complete email identical across retries of this signed event.
					const token = yield* Effect.tryPromise({
						try: () =>
							new SignJWT({
								url: event.event_data.link_url,
							})
								.setProtectedHeader({
									alg: "HS256",
								})
								.setIssuer(options.origin)
								.setAudience("serakki-auth-mail")
								.setExpirationTime(expires)
								.sign(key),
						catch: () =>
							new AuthMailError({
								reason: "unavailable",
							}),
					});
					const link = new URL("/api/auth/link", options.origin);
					link.searchParams.set("link", token);
					const action = registration ? "Confirm your email" : "Sign in";
					const subject = `${action} — ${options.name}`;
					const text = `${options.name}\n\n${action} by opening this link in the browser where you requested it:\n${link.href}\n\nThis link expires at ${new Date(expires * 1000).toUTCString()}. If you did not request it, ignore this email.`;
					yield* Effect.tryPromise({
						try: async (signal) => {
							const response = await fetchFn("https://api.resend.com/emails", {
								method: "POST",
								signal: AbortSignal.any([
									signal,
									request.signal,
								]),
								headers: {
									Authorization: `Bearer ${options.apiKey}`,
									"Content-Type": "application/json",
									"Idempotency-Key": `neon-auth/${event.event_id}`,
								},
								body: JSON.stringify({
									from: `${options.name} <${options.sender}>`,
									to: [
										event.user.email,
									],
									subject,
									text,
									html: `<html><body style="font-family:system-ui,sans-serif;color:#29251e;max-width:560px;margin:auto;padding:32px"><h1>${escapeHtmlFn(options.name ?? "")}</h1><p>${action} to continue to Serakki.</p><p><a href="${escapeHtmlFn(link.href)}" style="display:inline-block;padding:14px 24px;background:#34495e;color:white;border-radius:6px;text-decoration:none">${action}</a></p><p>Open this link in the browser where you requested it. It expires at ${new Date(expires * 1000).toUTCString()}.</p><p>If you did not request this email, you can ignore it.</p></body></html>`,
								}),
							});
							if (!response.ok) {
								await response.body?.cancel();
								throw new Error("Mail was not accepted.");
							}
							z.object({
								id: z.string().min(1),
							}).parse(await response.json());
						},
						catch: () =>
							new AuthMailError({
								reason: "unavailable",
							}),
					});
					return new Response(null, {
						status: 204,
						headers,
					});
				}).pipe(
					Effect.timeoutOrElse({
						duration: 4_000,
						orElse: () =>
							Effect.fail(
								new AuthMailError({
									reason: "unavailable",
								}),
							),
					}),
					Effect.catchTag("AuthMailError", (error) =>
						Effect.logWarning("Auth email webhook rejected.").pipe(
							Effect.annotateLogs("reason", error.reason),
							Effect.as(
								new Response("Auth email could not be accepted.", {
									status: {
										unavailable: 503,
										signature: 403,
										request: 400,
										link: 400,
									}[error.reason],
									headers,
								}),
							),
						),
					),
				);
			const openLinkFx: AuthMail["openLinkFx"] = (request) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					const result = yield* Effect.tryPromise({
						try: async () => {
							try {
								const { payload } = await jwtVerify(
									new URL(request.url).searchParams.get("link") ?? "",
									key,
									{
										algorithms: [
											"HS256",
										],
										issuer: options.origin,
										audience: "serakki-auth-mail",
										currentDate: new Date(now),
									},
								);
								return {
									payload,
									expired: false,
								};
							} catch (cause) {
								// JWTExpired carries claims only after their signature, issuer and audience passed.
								if (cause instanceof errors.JWTExpired)
									return {
										payload: cause.payload,
										expired: true,
									};
								throw cause;
							}
						},
						catch: () =>
							new AuthMailError({
								reason: "link",
							}),
					});
					const envelope = yield* Effect.try({
						try: () => LinkSchema.parse(result.payload),
						catch: () =>
							new AuthMailError({
								reason: "link",
							}),
					});
					const { url, registration } = yield* admitLinkFx(envelope.url);
					return new Response(null, {
						status: 302,
						headers: {
							...headers,
							Location: result.expired
								? new URL(
										registration
											? "/register/link-expired"
											: "/login/link-expired",
										options.origin,
									).href
								: url.href,
						},
					});
				}).pipe(
					Effect.catchTag("AuthMailError", () =>
						Effect.succeed(
							new Response("Invalid sign-in link.", {
								status: 400,
								headers,
							}),
						),
					),
				);
			return {
				handleWebhookFx,
				openLinkFx,
			} satisfies AuthMail;
		}),
);

import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { Hono } from "hono";
import { vi } from "vitest";
import {
	NEON_AUTH_SESSION_CHALLENGE_COOKIE_NAME,
	NEON_AUTH_SESSION_COOKIE_NAME,
} from "@neondatabase/auth/server";
import { createRegistrationApiFx } from "~/registration/http/createRegistrationApiFx";
import { createRegistrationAcceptanceFx } from "~/registration/fx/createRegistrationAcceptanceFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

export const myOrigin = "https://my.dev.serakki.test";
export const apiOrigin = "https://api.dev.serakki.test";
export const authBaseUrl = "https://managed.neon.test/app/auth";
export const sessionCookie = `${NEON_AUTH_SESSION_COOKIE_NAME}=verified-session`;
export const challengeCookie = `${NEON_AUTH_SESSION_CHALLENGE_COOKIE_NAME}=challenge`;

export const createFixtureFx = Effect.gen(function* () {
	const { database, pool } = yield* createTestPostgresFx();
	const user = yield* Effect.sync(randomUUID);
	const other = yield* Effect.sync(randomUUID);
	yield* Effect.tryPromise(() =>
		pool.query('INSERT INTO neon_auth."user" (id) VALUES ($1), ($2)', [
			user,
			other,
		]),
	);
	const state: {
		mode: "valid" | "none" | "expired" | "unverified" | "unavailable" | "mismatch";
		sendStatus: number;
		receipt: string | undefined;
	} = {
		mode: "valid",
		sendStatus: 200,
		receipt: undefined,
	};
	const upstreamFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : input.toString());
		if (!url.href.startsWith(authBaseUrl)) throw new Error("Unexpected upstream.");
		if (url.pathname.endsWith("/sign-in/magic-link"))
			return Response.json(
				{
					status: true,
				},
				{
					status: state.sendStatus,
					headers: {
						"Set-Cookie": `${challengeCookie}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`,
					},
				},
			);
		if (state.mode === "unavailable")
			return new Response(null, {
				status: 503,
			});
		const cookie = new Headers(init?.headers).get("cookie") ?? "";
		const exchange =
			url.searchParams.get("neon_auth_session_verifier") === "valid-verifier" &&
			cookie.includes(challengeCookie);
		if (state.mode === "none" || (!exchange && !cookie.includes(sessionCookie)))
			return Response.json(null);
		if (url.searchParams.has("neon_auth_session_verifier") && !exchange)
			return new Response(null, {
				status: 401,
			});
		return Response.json(
			{
				user: {
					id: user,
					email: "player@example.test",
					emailVerified: state.mode !== "unverified",
					role: "admin",
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
				},
				session: {
					id: "session",
					token: "never-return-to-browser",
					userId: state.mode === "mismatch" ? other : user,
					expiresAt:
						state.mode === "expired"
							? "2020-01-01T00:00:00.000Z"
							: "2099-01-01T00:00:00.000Z",
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
				},
			},
			{
				headers: exchange
					? {
							"Set-Cookie": `${sessionCookie}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`,
						}
					: undefined,
			},
		);
	});
	vi.stubGlobal("fetch", upstreamFn);
	const props = {
		database,
		authBaseUrl,
		cookieSecret: "registration-test-secret-at-least-32-characters",
		myOrigin,
		apiOrigin,
		termsVersion: "2026-10-15",
		runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Effect.runPromise(operation),
	};
	const acceptance = yield* createRegistrationAcceptanceFx({
		secret: props.cookieSecret,
		issuer: apiOrigin,
	});
	state.receipt = yield* acceptance.issueFx({
		email: "player@example.test",
		version: props.termsVersion,
	});
	const agreed = yield* acceptance.readFx(state.receipt, "player@example.test");
	const app = new Hono().route("/api/registration", yield* createRegistrationApiFx(props));
	const postFn = (path: string, body: unknown = {}, origin = myOrigin) =>
		app.request(`${apiOrigin}/api/registration${path}`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: origin,
				Cookie: `${sessionCookie}; __Secure-serakki.registration=${state.receipt ?? ""}`,
			},
			body: JSON.stringify(body),
		});
	return {
		app,
		database,
		pool,
		user,
		other,
		state,
		upstreamFn,
		props,
		postFn,
		acceptance,
		agreed,
	};
});

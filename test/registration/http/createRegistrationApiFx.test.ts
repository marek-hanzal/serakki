import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createRegistrationApiFx } from "~/registration/http/createRegistrationApiFx";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { readUserLicensesFx } from "~/license/fx/readUserLicensesFx";
import {
	apiOrigin,
	myOrigin,
	challengeCookie,
	sessionCookie,
	createFixtureFx,
} from "./createRegistrationApiFx.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Registration identity boundary", () => {
	it("requires terms and the configured browser origin, and fixes all email destinations server-side", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { postFn, upstreamFn, database, user } = yield* createFixtureFx;
					for (const body of [
						{
							email: "player@example.test",
							terms: false,
							version: "2026-10-15",
						},
						{
							email: "player@example.test",
							terms: true,
							version: "2026-10-15",
							role: "root",
						},
					]) {
						expect((yield* Effect.promise(async () => postFn("", body))).status).toBe(
							400,
						);
					}
					expect(
						(yield* Effect.promise(async () =>
							postFn(
								"",
								{
									email: "player@example.test",
									terms: true,
									version: "2026-10-15",
								},
								"https://foreign.test",
							),
						)).status,
					).toBe(403);
					expect(upstreamFn).not.toHaveBeenCalled();
					const response = yield* Effect.promise(async () =>
						postFn("", {
							email: "player@example.test",
							terms: true,
							version: "2026-10-15",
						}),
					);
					expect(response.status).toBe(200);
					expect(yield* Effect.promise(async () => response.json())).toEqual({
						sent: true,
					});
					expect(JSON.parse(String(upstreamFn.mock.calls[0]?.[1]?.body))).toEqual({
						email: "player@example.test",
						callbackURL: `${apiOrigin}/api/registration/callback`,
						newUserCallbackURL: `${apiOrigin}/api/registration/callback`,
						errorCallbackURL: `${myOrigin}/register/?error=link`,
					});
					expect(response.headers.get("set-cookie")).toContain("SameSite=Lax");
					expect(response.headers.get("set-cookie")).not.toContain("Partitioned");
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([]);
				}),
			),
		);
	});
	it("exchanges the Managed Auth verifier through the official SDK and retains host-only HttpOnly cookies on redirects", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { app, database, user } = yield* createFixtureFx;
					const exchange = yield* Effect.promise(async () =>
						app.request(
							`${apiOrigin}/api/registration/callback?neon_auth_session_verifier=valid-verifier`,
							{
								headers: {
									Cookie: challengeCookie,
								},
							},
						),
					);
					expect(exchange.status).toBe(302);
					expect(exchange.headers.get("location")).toBe(
						`${apiOrigin}/api/registration/callback`,
					);
					const cookies = exchange.headers.getSetCookie().join("; ");
					for (const attribute of [
						sessionCookie,
						"HttpOnly",
						"Secure",
						"SameSite=Lax",
					])
						expect(cookies).toContain(attribute);
					expect(cookies).not.toContain("Domain=");
					expect(cookies).not.toContain("Partitioned");
					const callback = yield* Effect.promise(async () =>
						app.request(`${apiOrigin}/api/registration/callback`, {
							headers: {
								Cookie: sessionCookie,
							},
						}),
					);
					expect(callback.headers.get("location")).toBe(
						`${myOrigin}/register/?complete=1`,
					);
					const invalid = yield* Effect.promise(async () =>
						app.request(
							`${apiOrigin}/api/registration/callback?neon_auth_session_verifier=invalid`,
							{
								headers: {
									Cookie: sessionCookie,
								},
							},
						),
					);
					expect(invalid.headers.get("location")).toBe(
						`${myOrigin}/register/?error=link`,
					);
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([]);
				}),
			),
		);
	});
	it("derives the fixed user grant from a live verified session, retains root and retries a failed write without granting another account", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { postFn, database, user, other, pool, upstreamFn } =
						yield* createFixtureFx;
					yield* assignRoleFx({
						database,
						grant: {
							user,
							role: "root",
						},
					});
					expect(
						(yield* Effect.promise(async () =>
							postFn("/complete", {
								user: other,
								role: "root",
							}),
						)).status,
					).toBe(400);
					yield* Effect.tryPromise(() =>
						pool.query(
							"ALTER TABLE user_role ADD CONSTRAINT test_failure CHECK (role <> '\"user\"')",
						),
					);
					expect((yield* Effect.promise(async () => postFn("/complete"))).status).toBe(
						503,
					);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("user_terms").selectAll().execute(),
						),
					).toEqual([]);
					yield* Effect.tryPromise(() =>
						pool.query("ALTER TABLE user_role DROP CONSTRAINT test_failure"),
					);
					for (let attempt = 0; attempt < 2; attempt++) {
						const response = yield* Effect.promise(async () => postFn("/complete"));
						expect(response.status).toBe(200);
						expect(yield* Effect.promise(async () => response.json())).toEqual({
							id: user,
							email: "player@example.test",
						});
					}
					expect(
						upstreamFn.mock.calls.every(
							([input]) =>
								new URL(String(input)).searchParams.get("disableCookieCache") ===
								"true",
						),
					).toBe(true);
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([
						"root",
						"user",
					]);
					expect(
						yield* readUserRolesFx({
							database,
							user: other,
						}),
					).toEqual([]);
					expect(
						yield* readUserLicensesFx({
							database,
							user,
						}),
					).toEqual([]);
				}),
			),
		);
	});
	it("rejects expired, unverified, mismatched and absent sessions and reports unconfigured Auth separately", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { postFn, state, props, database, user } = yield* createFixtureFx;
					for (const mode of [
						"expired",
						"unverified",
						"mismatch",
						"none",
					] as const) {
						state.mode = mode;
						expect(
							(yield* Effect.promise(async () => postFn("/complete"))).status,
						).toBe(401);
					}
					state.mode = "unavailable";
					expect((yield* Effect.promise(async () => postFn("/complete"))).status).toBe(
						503,
					);
					const unavailable = new Hono().route(
						"/api/registration",
						yield* createRegistrationApiFx({
							...props,
							authBaseUrl: undefined,
						}),
					);
					expect(
						(yield* Effect.promise(async () =>
							unavailable.request("/api/registration", {
								method: "POST",
							}),
						)).status,
					).toBe(503);
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([]);
				}),
			),
		);
	});
});

import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createFixtureFx, callback, origin, secret } from "./NativeAuth.test/fixture";

it("rejects unconfigured Auth and provider errors without acquiring persistence or contacting a provider", async () => {
	const fetchFn = vi.fn<typeof fetch>();
	vi.stubGlobal("fetch", fetchFn);
	const auth = await Effect.runPromise(
		createHostedAuthFx({
			database: undefined,
			origin,
			secret,
		}),
	);
	expect(auth.configured).toBe(false);
	expect(
		await Effect.runPromise(auth.readSessionFx(new Request(callback)).pipe(Effect.result)),
	).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "unavailable",
		},
	});
	const rejected = await Effect.runPromise(
		auth.callbackFx({
			request: new Request(`${callback}?error=INVALID_TOKEN`, {
				headers: {
					Cookie: "unrelated-browser-account",
				},
			}),
			successUrl: `${origin}/my/dashboard`,
			errorUrl: `${origin}/login/link-expired`,
		}),
	);
	expect(rejected.headers.get("location")).toBe(`${origin}/login/link-expired`);
	expect(rejected.headers.getSetCookie()).toEqual([]);
	expect(fetchFn).not.toHaveBeenCalled();
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"native Better Auth PostgreSQL boundary",
	() => {
		it("retains the browser session when durable logout fails and revokes only that session on retry", async () =>
			Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const fixture = yield* createFixtureFx;
						const first = yield* Effect.promise(() => fixture.startFn());
						const firstMessage = first.message;
						if (firstMessage === undefined) throw new Error("Expected native link.");
						const admitted = yield* Effect.promise(() =>
							fixture.verifyFn(firstMessage),
						);
						const cookie = fixture.cookieFn(admitted);
						const another = yield* Effect.promise(() => fixture.startFn());
						const anotherMessage = another.message;
						if (anotherMessage === undefined)
							throw new Error("Expected another native link.");
						const anotherResponse = yield* Effect.promise(() =>
							fixture.verifyFn(anotherMessage),
						);
						const anotherRequest = fixture.requestFn(fixture.cookieFn(anotherResponse));
						const request = new Request(`${origin}/api/auth/logout`, {
							method: "POST",
							headers: {
								Origin: origin,
								Cookie: cookie,
							},
						});
						const wrongMethod = yield* fixture.auth.requestFx(
							"sign-out",
							new Request(request.url, {
								method: "GET",
								headers: request.headers,
							}),
						);
						expect(wrongMethod.status).toBe(405);
						const foreign = yield* fixture.auth.requestFx(
							"sign-out",
							new Request(request.url, {
								method: "POST",
								headers: {
									Cookie: cookie,
									Origin: "https://foreign.test",
								},
							}),
						);
						expect(foreign.status).toBe(403);
						expect(
							(yield* fixture.auth.readSessionFx(fixture.requestFn(cookie))).user
								.email,
						).toBe("player@example.test");
						yield* Effect.promise(() =>
							fixture.pool.query(`
					CREATE FUNCTION auth.reject_logout() RETURNS trigger LANGUAGE plpgsql AS $$
					BEGIN RAISE EXCEPTION 'Synthetic revocation failure'; END $$;
					CREATE TRIGGER reject_logout BEFORE DELETE ON auth.session
					FOR EACH ROW EXECUTE FUNCTION auth.reject_logout();
				`),
						);
						const rejected = yield* fixture.auth
							.requestFx("sign-out", request.clone())
							.pipe(Effect.result);
						expect(rejected).toMatchObject({
							_tag: "Failure",
							failure: {
								reason: "unavailable",
							},
						});
						expect(
							(yield* fixture.auth.readSessionFx(fixture.requestFn(cookie))).user
								.email,
						).toBe("player@example.test");
						yield* Effect.promise(() =>
							fixture.pool.query(
								"DROP TRIGGER reject_logout ON auth.session; DROP FUNCTION auth.reject_logout()",
							),
						);
						const loggedOut = yield* fixture.auth.requestFx(
							"sign-out",
							request.clone(),
						);
						expect(loggedOut.status).toBe(200);
						expect(loggedOut.headers.getSetCookie().join(" ")).toContain(
							"serakki.session_token=;",
						);
						expect(
							yield* fixture.auth
								.readSessionFx(fixture.requestFn(cookie))
								.pipe(Effect.result),
						).toMatchObject({
							_tag: "Failure",
							failure: {
								reason: "session",
							},
						});
						expect((yield* fixture.auth.readSessionFx(anotherRequest)).user.email).toBe(
							"player@example.test",
						);
						expect(
							(yield* fixture.auth.requestFx("sign-out", request.clone())).status,
						).toBe(200);
						yield* Effect.promise(() =>
							fixture.pool.query(
								"ALTER TABLE auth.session RENAME TO unavailable_session",
							),
						);
						const lookupFailure = yield* fixture.auth
							.requestFx(
								"sign-out",
								new Request(request.url, {
									method: "POST",
									headers: {
										Origin: origin,
										Cookie: fixture.cookieFn(anotherResponse),
									},
								}),
							)
							.pipe(Effect.result);
						expect(lookupFailure).toMatchObject({
							_tag: "Failure",
							failure: {
								reason: "unavailable",
							},
						});
						yield* Effect.promise(() =>
							fixture.pool.query(
								"ALTER TABLE auth.unavailable_session RENAME TO session",
							),
						);
						expect((yield* fixture.auth.readSessionFx(anotherRequest)).user.email).toBe(
							"player@example.test",
						);
						const malformed = yield* fixture.auth.requestFx(
							"sign-out",
							new Request(request.url, {
								method: "POST",
								headers: {
									Origin: origin,
									Cookie: `${cookie}x`,
								},
							}),
						);
						expect(malformed.status).toBe(200);
					}),
				),
			));

		it(
			"constructs lazily, stores only a hashed token and atomically creates at most one verified session",
			async () =>
				Effect.runPromise(
					Effect.scoped(
						Effect.gen(function* () {
							const fixture = yield* createFixtureFx;
							expect(fixture.pool.totalCount).toBe(1); // The schema fixture owns this connection, not Auth construction.
							const executeFn = vi.spyOn(
								fixture.database.getExecutor(),
								"executeQuery",
							);
							yield* fixture.factory;
							expect(executeFn).not.toHaveBeenCalled();
							executeFn.mockRestore();
							const fetchFn = vi.fn<typeof fetch>(() => {
								throw new Error("Auth must not contact a remote provider.");
							});
							vi.stubGlobal("fetch", fetchFn);
							const { response, message } = yield* Effect.promise(() =>
								fixture.startFn(),
							);
							expect(response.status).toBe(200);
							expect(message).toBeDefined();
							if (!message) throw new Error("Expected native magic link.");
							expect(new URL(message.url).origin).toBe(origin);
							expect(new URL(message.url).pathname).toBe(
								"/api/auth/magic-link/verify",
							);
							const verification = yield* Effect.promise(() =>
								fixture.pool.query<{
									identifier: string;
									expiresAt: Date;
								}>('SELECT identifier, "expiresAt" FROM auth.verification'),
							);
							expect(verification.rows).toHaveLength(1);
							expect(verification.rows[0]?.identifier).not.toContain(message.token);
							expect(verification.rows[0]?.expiresAt.getTime()).toBeGreaterThan(
								Date.now() + 890_000,
							);
							const results = yield* Effect.promise(() =>
								Promise.all([
									fixture.verifyFn(message),
									fixture.verifyFn(message),
								]),
							);
							expect(
								results
									.map((value) => value.headers.get("location"))
									.filter((value) => value === callback),
							).toHaveLength(1);
							expect(
								results.filter((value) => value.headers.getSetCookie().length > 0),
							).toHaveLength(1);
							const admitted = results.find(
								(value) => value.headers.getSetCookie().length > 0,
							);
							if (!admitted) throw new Error("Expected admitted native session.");
							expect(admitted.headers.getSetCookie().join(" ")).toContain("HttpOnly");
							expect(admitted.headers.getSetCookie().join(" ")).toContain("Secure");
							const session = yield* fixture.auth.readSessionFx(
								fixture.requestFn(fixture.cookieFn(admitted)),
							);
							expect(session.user.email).toBe(message.email);
							expect(session.user.id).toMatch(
								/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
							);
							const identities = yield* Effect.promise(() =>
								fixture.pool.query<{
									verified: boolean;
									sessions: string;
								}>(
									'SELECT "emailVerified" AS verified, (SELECT count(*) FROM auth.session) AS sessions FROM auth."user"',
								),
							);
							expect(identities.rows).toEqual([
								{
									verified: true,
									sessions: "1",
								},
							]);
							expect(fetchFn).not.toHaveBeenCalled();
						}),
					),
				),
			15_000,
		);

		it(
			"uses the verified link identity despite another browser account and rejects provider errors before session rescue",
			async () =>
				Effect.runPromise(
					Effect.scoped(
						Effect.gen(function* () {
							const fixture = yield* createFixtureFx;
							const alice = yield* Effect.promise(() =>
								fixture.startFn("alice@example.test"),
							);
							if (!alice.message) throw new Error("Expected Alice link.");
							const aliceResponse = yield* Effect.promise(() =>
								fixture.verifyFn(alice.message!),
							);
							const aliceCookie = fixture.cookieFn(aliceResponse);
							const bob = yield* Effect.promise(() =>
								fixture.startFn("bob@example.test"),
							);
							if (!bob.message) throw new Error("Expected Bob link.");
							const bobResponse = yield* Effect.promise(() =>
								fixture.verifyFn(bob.message!, aliceCookie),
							);
							const bobCookie = fixture.cookieFn(bobResponse);
							const bobSession = yield* fixture.auth.readSessionFx(
								fixture.requestFn(bobCookie),
							);
							expect(bobSession.user.email).toBe("bob@example.test");
							const rejected = yield* fixture.auth.callbackFx({
								request: new Request(`${callback}?error=INVALID_TOKEN`, {
									headers: {
										Cookie: aliceCookie,
									},
								}),
								successUrl: `${origin}/my/dashboard`,
								errorUrl: `${origin}/login/link-expired`,
							});
							expect(rejected.headers.get("location")).toBe(
								`${origin}/login/link-expired`,
							);
							expect(rejected.headers.getSetCookie()).toEqual([]);
							const replay = yield* Effect.promise(() =>
								fixture.verifyFn(bob.message!, aliceCookie),
							);
							expect(
								new URL(replay.headers.get("location") ?? "").searchParams.get(
									"error",
								),
							).toBe("INVALID_TOKEN");
							expect(replay.headers.getSetCookie()).toEqual([]);
						}),
					),
				),
			15_000,
		);

		it(
			"reads live revocation and email verification, renews cookies and rejects expired tokens and sessions",
			async () =>
				Effect.runPromise(
					Effect.scoped(
						Effect.gen(function* () {
							const fixture = yield* createFixtureFx;
							const { message } = yield* Effect.promise(() => fixture.startFn());
							if (!message) throw new Error("Expected native link.");
							const response = yield* Effect.promise(() => fixture.verifyFn(message));
							const request = fixture.requestFn(fixture.cookieFn(response));
							yield* Effect.promise(() =>
								fixture.pool.query(
									"UPDATE auth.session SET \"expiresAt\" = now() + interval '1 hour', \"updatedAt\" = now() - interval '2 days'",
								),
							);
							const renewed = yield* fixture.auth.readSessionFx(request);
							expect(renewed.cookies.join(" ")).toContain("serakki.session_token=");
							yield* Effect.promise(() =>
								fixture.pool.query(
									'UPDATE auth."user" SET "emailVerified" = false',
								),
							);
							expect(
								yield* fixture.auth.readSessionFx(request).pipe(Effect.result),
							).toMatchObject({
								_tag: "Failure",
								failure: {
									reason: "session",
								},
							});
							yield* Effect.promise(() =>
								fixture.pool.query(
									'UPDATE auth."user" SET "emailVerified" = true; UPDATE auth.session SET "expiresAt" = now() - interval \'1 second\'',
								),
							);
							expect(
								yield* fixture.auth.readSessionFx(request).pipe(Effect.result),
							).toMatchObject({
								_tag: "Failure",
								failure: {
									reason: "session",
								},
							});
							const expired = yield* Effect.promise(() =>
								fixture.startFn("expired@example.test"),
							);
							if (!expired.message) throw new Error("Expected expiring native link.");
							yield* Effect.promise(() =>
								fixture.pool.query(
									"UPDATE auth.verification SET \"expiresAt\" = now() - interval '1 second'",
								),
							);
							const expiredResponse = yield* Effect.promise(() =>
								fixture.verifyFn(expired.message!),
							);
							expect(
								new URL(
									expiredResponse.headers.get("location") ?? "",
								).searchParams.get("error"),
							).toBe("INVALID_TOKEN");
							expect(expiredResponse.headers.getSetCookie()).toEqual([]);
							const valid = yield* Effect.promise(() => fixture.startFn());
							if (!valid.message) throw new Error("Expected new native link.");
							const validResponse = yield* Effect.promise(() =>
								fixture.verifyFn(valid.message!),
							);
							const validRequest = fixture.requestFn(fixture.cookieFn(validResponse));
							yield* fixture.auth.readSessionFx(validRequest);
							yield* Effect.promise(() =>
								fixture.pool.query("DELETE FROM auth.session"),
							);
							expect(
								yield* fixture.auth.readSessionFx(validRequest).pipe(Effect.result),
							).toMatchObject({
								_tag: "Failure",
								failure: {
									reason: "session",
								},
							});
						}),
					),
				),
			15_000,
		);

		it(
			"shares an atomic email budget across instances without extending rejection or allocating buckets for unknown tokens",
			async () =>
				Effect.runPromise(
					Effect.scoped(
						Effect.gen(function* () {
							const fixture = yield* createFixtureFx;
							const another = yield* fixture.factory;
							const startFn = (index: number) =>
								Effect.runPromise(
									(index % 2 === 0 ? fixture.auth : another).requestFx(
										"sign-in/magic-link",
										new Request(`${origin}/api/auth/login`, {
											method: "POST",
											headers: {
												Origin: origin,
												"Content-Type": "application/json",
											},
											body: JSON.stringify({
												email: "player@example.test",
												callbackURL: callback,
											}),
										}),
									),
								);
							const responses = yield* Effect.promise(() =>
								Promise.all(
									Array.from(
										{
											length: 8,
										},
										(_, index) => startFn(index),
									),
								),
							);
							expect(
								responses.filter((response) => response.status === 200),
							).toHaveLength(5);
							expect(
								responses.filter((response) => response.status === 429),
							).toHaveLength(3);
							expect(fixture.messages).toHaveLength(5);
							const before = yield* Effect.promise(() =>
								fixture.pool.query(
									'SELECT key, count, "lastRequest" FROM auth.rate',
								),
							);
							expect(before.rows).toHaveLength(1);
							expect(before.rows[0]?.key).not.toContain("player@example.test");
							expect(before.rows[0]?.count).toBe(5);
							expect((yield* Effect.promise(() => startFn(0))).status).toBe(429);
							const after = yield* Effect.promise(() =>
								fixture.pool.query(
									'SELECT key, count, "lastRequest" FROM auth.rate',
								),
							);
							expect(after.rows).toEqual(before.rows);
							const invalid = new URL("/api/auth/magic-link/verify", origin);
							invalid.searchParams.set("token", "unknown-token");
							invalid.searchParams.set("callbackURL", callback);
							yield* fixture.auth.requestFx(
								"magic-link/verify",
								new Request(invalid),
							);
							expect(
								(yield* Effect.promise(() =>
									fixture.pool.query("SELECT count(*) FROM auth.rate"),
								)).rows[0]?.count,
							).toBe("1");
							yield* Effect.promise(() =>
								fixture.pool.query(
									'UPDATE auth.rate SET "lastRequest" = "lastRequest" - 900001',
								),
							);
							expect((yield* Effect.promise(() => startFn(0))).status).toBe(200);
							expect(fixture.messages).toHaveLength(6);
						}),
					),
				),
			15_000,
		);
	},
);

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { admitUserRequestFx } from "~/user-admission/fx/admitUserRequestFx";
import { createFixtureFx, origin } from "./NativeAuth.test/fixture";

const mergeCookiesFn = (previous: string, updates: readonly string[]) => {
	const cookies = new Map(
		previous
			.split("; ")
			.filter(Boolean)
			.map((value) => {
				const index = value.indexOf("=");
				return [
					value.slice(0, index),
					value.slice(index + 1),
				];
			}),
	);
	for (const update of updates) {
		const pair = update.split(";")[0] ?? "";
		const index = pair.indexOf("=");
		if (pair.slice(index + 1) === "") cookies.delete(pair.slice(0, index));
		else cookies.set(pair.slice(0, index), pair.slice(index + 1));
	}
	return [
		...cookies,
	]
		.map(([name, value]) => `${name}=${value}`)
		.join("; ");
};

afterEach(() => vi.useRealTimers());

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("native Auth cache and Admin", () => {
	it("uses the signed cache without SQL, revalidates after five minutes and clears both cookies on durable logout", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const { message } = yield* Effect.promise(() => fixture.startFn());
					if (!message) throw new Error("Expected login link.");
					const response = yield* Effect.promise(() => fixture.verifyFn(message));
					let cookie = fixture.cookieFn(response);
					expect(cookie).toContain("serakki.session_data=");
					const client = yield* Effect.promise(() => fixture.pool.connect());
					client.release();
					const queryFn = vi.spyOn(client, "query");
					const started = Date.now();
					vi.useFakeTimers({
						toFake: [
							"Date",
						],
					});
					vi.setSystemTime(started + 240_000);
					const cached = yield* fixture.auth.readSessionFx(fixture.requestFn(cookie));
					expect(cached.user.email).toBe(message.email);
					expect(cached.cookies).toEqual([]);
					expect(queryFn).not.toHaveBeenCalled();
					yield* Effect.promise(() =>
						fixture.pool.query('UPDATE auth."user" SET email = $1', [
							"changed@example.test",
						]),
					);
					queryFn.mockClear();
					vi.setSystemTime(started + 301_000);
					const renewed = yield* fixture.auth.readSessionFx(fixture.requestFn(cookie));
					expect(renewed.user.email).toBe("changed@example.test");
					expect(queryFn).toHaveBeenCalled();
					expect(renewed.cookies.join(" ")).toContain("Max-Age=300");
					cookie = mergeCookiesFn(cookie, renewed.cookies);
					queryFn.mockClear();
					yield* fixture.auth.readSessionFx(fixture.requestFn(cookie));
					expect(queryFn).not.toHaveBeenCalled();
					const logout = yield* fixture.auth.requestFx(
						"sign-out",
						new Request(`${origin}/api/auth/logout`, {
							method: "POST",
							headers: {
								Cookie: cookie,
								Origin: origin,
							},
						}),
					);
					expect(logout.status).toBe(200);
					expect(logout.headers.getSetCookie().join(" ")).toContain(
						"serakki.session_data=;",
					);
					expect(logout.headers.getSetCookie().join(" ")).toContain(
						"serakki.session_token=;",
					);
					const cleared = mergeCookiesFn(cookie, logout.headers.getSetCookie());
					expect(
						(yield* fixture.auth
							.readSessionFx(fixture.requestFn(cleared))
							.pipe(Effect.result))._tag,
					).toBe("Failure");
					// A copied cache remains a signed snapshot until expiry; logout still revokes its DB session.
					expect(
						(yield* fixture.auth.readSessionFx(fixture.requestFn(cookie))).user.email,
					).toBe("changed@example.test");
					vi.setSystemTime(started + 602_000);
					expect(
						(yield* fixture.auth
							.readSessionFx(fixture.requestFn(cookie))
							.pipe(Effect.result))._tag,
					).toBe("Failure");
				}),
			),
		);
	});

	it("lets only root use native Admin and rejects a banned account in one admission query despite a valid cache", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const root = yield* Effect.promise(() => fixture.startFn("root@example.test"));
					const player = yield* Effect.promise(() => fixture.startFn());
					if (!root.message || !player.message)
						throw new Error("Expected account links.");
					const rootResponse = yield* Effect.promise(() =>
						fixture.verifyFn(root.message!),
					);
					const playerResponse = yield* Effect.promise(() =>
						fixture.verifyFn(player.message!),
					);
					const playerCookie = fixture.cookieFn(playerResponse);
					const session = yield* fixture.auth.readSessionFx(
						fixture.requestFn(playerCookie),
					);
					yield* Effect.promise(() =>
						fixture.pool.query('UPDATE auth."user" SET role = $1 WHERE email = $2', [
							"root,user",
							"root@example.test",
						]),
					);
					// Drop root's old role snapshot after the operator changes its native role.
					const rootCookie = fixture
						.cookieFn(rootResponse)
						.split("; ")
						.filter((value) => value.startsWith("__Secure-serakki.session_token="))
						.join("; ");
					const banRequestFn = (cookie: string) =>
						new Request(`${origin}/api/auth/admin/ban-user`, {
							method: "POST",
							headers: {
								Cookie: cookie,
								Origin: origin,
								"Content-Type": "application/json",
							},
							body: JSON.stringify({
								userId: session.user.id,
							}),
						});
					expect(
						(yield* fixture.auth.requestFx(
							"admin/ban-user",
							banRequestFn(playerCookie),
						)).status,
					).toBe(403);
					expect(
						(yield* fixture.auth.requestFx("admin/ban-user", banRequestFn(rootCookie)))
							.status,
					).toBe(200);
					expect(
						(yield* fixture.auth.readSessionFx(fixture.requestFn(playerCookie))).user
							.id,
					).toBe(session.user.id);
					const client = yield* Effect.promise(() => fixture.pool.connect());
					client.release();
					const queryFn = vi.spyOn(client, "query");
					const rejected = yield* admitUserRequestFx({
						database: fixture.database,
						user: session.user,
					}).pipe(Effect.result);
					expect(rejected).toMatchObject({
						_tag: "Failure",
						failure: {
							reason: "blocked",
						},
					});
					expect(queryFn).toHaveBeenCalledTimes(1);
					const fresh = yield* Effect.promise(() => fixture.startFn());
					if (!fresh.message) throw new Error("Expected verification attempt.");
					const denied = yield* Effect.promise(() => fixture.verifyFn(fresh.message!));
					expect(denied.headers.getSetCookie()).toEqual([]);
					expect(
						(yield* Effect.promise(() =>
							fixture.pool.query('SELECT id FROM auth.session WHERE "userId" = $1', [
								session.user.id,
							]),
						)).rows,
					).toEqual([]);
					// The shared SQL gate uses the same native expiry policy as Admin session creation.
					yield* Effect.promise(() =>
						fixture.pool.query(
							'UPDATE auth."user" SET "banExpires" = now() - interval \'1 second\' WHERE id = $1',
							[
								session.user.id,
							],
						),
					);
					yield* admitUserRequestFx({
						database: fixture.database,
						user: session.user,
					});
				}),
			),
		);
	});
});

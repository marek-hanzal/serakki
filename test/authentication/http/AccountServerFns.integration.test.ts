import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { appOrigin, createCloudFixtureFn } from "./CloudServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Cloud account server functions", () => {
	it("sends login only for an existing account, preserves its exact product return and leaves grants untouched", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, connectionString } = yield* createTestPostgresFx();
					const user = randomUUID();
					yield* Effect.promise(() =>
						pool.query(
							'INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, true, now(), now())',
							[
								user,
								"Player",
								"player@example.test",
							],
						),
					);
					const fixture = yield* Effect.acquireRelease(
						Effect.promise(() =>
							createCloudFixtureFn({
								connectionString,
								user,
							}),
						),
						(fixture) => Effect.promise(() => fixture.runtime.dispose()),
					);
					const destination = `${appOrigin}/my/studio/example/editor/items/list?sort=name`;
					fixture.state.sendCookies = [
						"delivery=accepted; Path=/; HttpOnly; Secure",
					];
					for (const email of [
						"unknown@example.test",
						"player@example.test",
					]) {
						const response = yield* Effect.promise(() =>
							fixture.invokeFn(fixture.auth.authLoginFn, {
								email,
								return: destination,
							}),
						);
						expect(response.status).toBe(200);
						expect(yield* Effect.promise(() => response.json())).toEqual({
							sent: true,
						});
						expect(response.headers.getSetCookie()).toEqual(
							email === "player@example.test"
								? [
										expect.stringContaining("delivery=accepted"),
									]
								: [],
						);
					}
					expect(fixture.authRequestFn).toHaveBeenCalledTimes(1);
					const request = fixture.authRequestFn.mock.calls[0]?.[1];
					if (request === undefined) throw new Error("Missing Auth request.");
					const input = yield* Effect.promise(() => request.json());
					expect(input.callbackURL).toBe(destination);
					expect(new URL(input.errorCallbackURL).pathname).toBe("/login/link-expired");
					expect(input).not.toHaveProperty("newUserCallbackURL");
					for (const failure of [
						429,
						503,
						"transport",
					] as const) {
						fixture.state.sendStatus = failure === "transport" ? 200 : failure;
						fixture.state.sendFailure = failure === "transport";
						fixture.state.sendCookies = [
							"delivery=rejected; Path=/; HttpOnly; Secure",
						];
						for (const email of [
							"unknown@example.test",
							"player@example.test",
						]) {
							const response = yield* Effect.promise(() =>
								fixture.invokeFn(fixture.auth.authLoginFn, {
									email,
									return: destination,
								}),
							);
							expect(response.status).toBe(
								email === "player@example.test" ? 503 : 200,
							);
							expect(response.headers.getSetCookie()).toEqual([]);
							expect(response.headers.get("cache-control")).toBe("no-store");
							expect(response.headers.get("referrer-policy")).toBe("no-referrer");
							expect(yield* Effect.promise(() => response.json())).toEqual(
								email === "player@example.test"
									? {
											error: "Authentication is currently unavailable.",
										}
									: {
											sent: true,
										},
							);
						}
					}
					expect(
						yield* Effect.promise(() =>
							pool
								.query<{
									role: string | null;
								}>('SELECT role FROM auth."user" WHERE id = $1', [
									user,
								])
								.then((result) => result.rows[0]?.role),
						),
					).toBeNull();
				}),
			),
		);
	});
});

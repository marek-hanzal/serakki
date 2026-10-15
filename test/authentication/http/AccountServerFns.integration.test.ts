import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { assignLicenseFx } from "~/license/fx/assignLicenseFx";
import { appOrigin, createCloudFixtureFn } from "./CloudServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Cloud account server functions", () => {
	it("returns only the verified caller's license windows, including scheduled grants", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool, connectionString } = yield* createTestPostgresFx();
					const user = randomUUID();
					const other = randomUUID();
					yield* Effect.promise(() =>
						pool.query('INSERT INTO neon_auth."user" (id) VALUES ($1), ($2)', [
							user,
							other,
						]),
					);
					yield* assignLicenseFx({
						database,
						grant: {
							user,
							license: "serakki",
							from: new Date("2090-01-01T00:00:00.000Z"),
							to: new Date("2091-01-01T00:00:00.000Z"),
						},
					});
					yield* assignLicenseFx({
						database,
						grant: {
							user: other,
							license: "studio",
						},
					});
					const fixture = yield* Effect.promise(() =>
						createCloudFixtureFn({
							connectionString,
							user,
						}),
					);
					const request = new Request(`${appOrigin}/__server-function?user=${other}`, {
						headers: fixture.requestFn("GET").headers,
					});
					fixture.state.mode = "none";
					expect(
						(yield* Effect.promise(() =>
							fixture.invokeFn(fixture.licenses.userLicensesFn, undefined, request),
						)).status,
					).toBe(401);
					fixture.state.mode = "valid";
					const response = yield* Effect.promise(() =>
						fixture.invokeFn(fixture.licenses.userLicensesFn, undefined, request),
					);
					expect(response.status).toBe(200);
					expect(response.headers.get("cache-control")).toBe("no-store");
					expect(yield* Effect.promise(() => response.json())).toEqual([
						{
							license: "serakki",
							from: "2090-01-01T00:00:00.000Z",
							to: "2091-01-01T00:00:00.000Z",
						},
					]);
				}),
			),
		);
	});
	it("sends login only for an existing managed account, preserves its exact product return and leaves grants untouched", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database, connectionString } = yield* createTestPostgresFx();
					const user = randomUUID();
					yield* Effect.promise(() =>
						pool.query('ALTER TABLE neon_auth."user" ADD COLUMN email text'),
					);
					yield* Effect.promise(() =>
						pool.query('INSERT INTO neon_auth."user" (id, email) VALUES ($1, $2)', [
							user,
							"player@example.test",
						]),
					);
					const fixture = yield* Effect.promise(() =>
						createCloudFixtureFn({
							connectionString,
							user,
						}),
					);
					const destination = `${appOrigin}/my/studio/example/editor/items/list?sort=name`;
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
					}
					expect(fixture.upstreamFn).toHaveBeenCalledTimes(1);
					const input = JSON.parse(String(fixture.upstreamFn.mock.calls[0]?.[1]?.body));
					expect(new URL(input.callbackURL).searchParams.get("return")).toBe(destination);
					expect(input).not.toHaveProperty("newUserCallbackURL");
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_role").selectAll().execute(),
						),
					).toEqual([]);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("user_license").selectAll().execute(),
						),
					).toEqual([]);
				}),
			),
		);
	});
});

import "~test/application-backend/serverfn/mockStartServerFunctions";
import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Banned account admission", () => {
	it("rejects HTTP and RPC before protected work despite a verified cached identity, retaining one-hour grants and logout", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool, connectionString } = yield* createTestPostgresFx();
					const user = randomUUID();
					yield* Effect.promise(async () => {
						await pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, 'Player', 'player@example.test', true, now(), now())`,
							[
								user,
							],
						);
						vi.stubEnv(
							"SERAKKI_USER_DATA_STORAGE",
							JSON.stringify({
								endpoint: "https://de-s3.storage.bunnycdn.com",
								region: "de",
								bucket: "synthetic",
								accessKeyId: "synthetic",
								secretAccessKey: "synthetic-secret",
							}),
						);
						const fixture = await createCloudFixtureFn({
							connectionString,
							features: [
								"serakki",
								"studio",
							],
							user,
						});
						try {
							await import("~/_route");
							const { Route } = await import("~/@routes/api/my/files");
							const { UserDataFileSigner } = await import(
								"~/user-data/service/UserDataFileSigner"
							);
							const signer = await fixture.runtime.runPromise(UserDataFileSigner);
							const signFx = vi.spyOn(signer, "signFx");
							const requestFn = () =>
								new Request(`${appOrigin}/api/my/files`, {
									method: "POST",
									headers: {
										...Object.fromEntries(fixture.requestFn().headers),
										"Content-Type": "application/json",
									},
									body: JSON.stringify({
										action: "write",
										path: "game/saves/synthetic/current.serasave",
										size: 1,
									}),
								});
							const granted = await invokeServerRouteTestFn(Route, requestFn());
							expect(granted.status).toBe(200);
							const grant = await granted.json();
							expect(new URL(grant.url).searchParams.get("X-Amz-Expires")).toBe(
								"3600",
							);
							signFx.mockClear();
							await pool.query('UPDATE auth."user" SET banned = true WHERE id = $1', [
								user,
							]);
							const responses = [
								await invokeServerRouteTestFn(Route, requestFn()),
								await fixture.invokeFn(
									fixture.stripe.readEntitlementsFn,
									undefined,
									fixture.requestFn("GET"),
								),
								await fixture.invokeFn(
									fixture.auth.authSessionFn,
									undefined,
									fixture.requestFn("GET"),
								),
								await fixture.invokeFn(
									fixture.registration.registrationCompleteFn,
									{},
								),
							];
							for (const response of responses) {
								expect(response.status).toBe(403);
								expect(response.headers.get("cache-control")).toContain("no-store");
								expect(response.headers.has("retry-after")).toBe(false);
							}
							expect(signFx).not.toHaveBeenCalled();
							expect(
								await database.selectFrom("user_terms").selectAll().execute(),
							).toEqual([]);
							expect(
								(
									await database
										.selectFrom("rate_limit")
										.select("requests")
										.where("user", "=", user)
										.executeTakeFirstOrThrow()
								).requests,
							).toBe(1);
							expect((await fixture.invokeFn(fixture.auth.authLogoutFn)).status).toBe(
								200,
							);
						} finally {
							await fixture.runtime.dispose();
						}
					});
				}),
			),
		);
	});
});

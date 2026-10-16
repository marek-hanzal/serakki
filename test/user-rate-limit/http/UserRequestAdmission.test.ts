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

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Verified user request admission", () => {
	it("shares HTTP and RPC budget by verified identity and rejects before protected writes while retaining renewal", async () => {
		await Effect.runPromise(
			Effect.scoped(
				createTestPostgresFx().pipe(
					Effect.flatMap(({ database, pool, connectionString }) =>
						Effect.promise(async () => {
							const user = randomUUID();
							const other = randomUUID();
							vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://my.example.test");
							vi.stubEnv("SERAKKI_USER_DATA_KEY", "synthetic-test-key");
							await pool.query(
								'INSERT INTO neon_auth."user" (id) VALUES ($1), ($2)',
								[
									user,
									other,
								],
							);
							const fixture = await createCloudFixtureFn({
								connectionString,
								user,
								sessionCookies: [
									"renewed=session; Path=/; HttpOnly; Secure",
								],
							});
							try {
								await import("~/_route");
								const { Route } = await import("~/@routes/api/my/storage");
								const { Route: FilesRoute } = await import(
									"~/@routes/api/my/files"
								);
								const { UserDataFileSigner } = await import(
									"~/user-data/service/UserDataFileSigner"
								);
								const signer = await fixture.runtime.runPromise(UserDataFileSigner);
								const signFx = vi.spyOn(signer, "signFx");
								const fileRequestFn = () =>
									new Request(`${appOrigin}/api/my/files`, {
										method: "POST",
										headers: new Headers([
											...fixture.requestFn().headers,
											[
												"Content-Type",
												"application/json",
											],
										]),
										body: JSON.stringify({
											action: "write",
											path: "game/saves/synthetic/current.serasave",
											size: 1,
										}),
									});
								const request = new Request(
									`${appOrigin}/api/my/storage?user=${other}`,
									{
										headers: fixture.requestFn("GET").headers,
									},
								);
								expect((await invokeServerRouteTestFn(Route, request)).status).toBe(
									200,
								);
								for (const [operation, input] of [
									[
										fixture.licenses.licenseClaimFn,
										{
											license: "serakki-mini",
										},
									],
								] as const)
									expect((await fixture.invokeFn(operation, input)).status).toBe(
										200,
									);
								expect(signFx).not.toHaveBeenCalled();
								expect(
									(
										await database
											.selectFrom("rate_limit")
											.selectAll()
											.execute()
									).map((row) => [
										row.user,
										row.requests,
									]),
								).toEqual([
									[
										user,
										2,
									],
								]);
								await database
									.updateTable("rate_limit")
									.set({
										requests: 299,
									})
									.where("user", "=", user)
									.execute();
								expect(
									(
										await fixture.invokeFn(fixture.licenses.licenseClaimFn, {
											license: "serakki-mini",
										})
									).status,
								).toBe(200);
								const responses = [
									await invokeServerRouteTestFn(Route, request),
									await invokeServerRouteTestFn(FilesRoute, fileRequestFn()),
									await fixture.invokeFn(fixture.licenses.licenseClaimFn, {
										license: "studio",
									}),
									await fixture.invokeFn(fixture.saves.savesWriteFn, {
										packageId: "synthetic",
										bytes: new Uint8Array([
											2,
										]),
									}),
									await fixture.invokeFn(fixture.projects.projectDeleteFn, {
										projectId: "never-delete",
									}),
									await fixture.invokeFn(
										fixture.registration.registrationCompleteFn,
										{},
									),
								];
								for (const response of responses) {
									expect(response.status).toBe(429);
									expect(
										Number(response.headers.get("retry-after")),
									).toBeGreaterThan(0);
									expect(response.headers.get("cache-control")).toContain(
										"no-store",
									);
									expect(
										response.headers
											.getSetCookie()
											.some((cookie) =>
												cookie.startsWith("renewed=session;"),
											),
									).toBe(true);
								}
								expect(signFx).not.toHaveBeenCalled();
								expect(
									(
										await database
											.selectFrom("user_license")
											.selectAll()
											.execute()
									).map((row) => row.license),
								).toEqual([
									JSON.stringify("serakki-mini"),
								]);
								expect(
									await database.selectFrom("user_terms").selectAll().execute(),
								).toEqual([]);
								// A caller-provided ID never chooses the counter; only the next verified session can change it.
								fixture.state.user = other;
								expect(
									(
										await fixture.invokeFn(fixture.licenses.licenseClaimFn, {
											license: "serakki-mini",
										})
									).status,
								).toBe(200);
								expect(
									(
										await database
											.selectFrom("rate_limit")
											.selectAll()
											.where("user", "=", other)
											.executeTakeFirstOrThrow()
									).requests,
								).toBe(1);
								fixture.state.user = user;
								expect(
									(
										await fixture.invokeFn(
											fixture.auth.authSessionFn,
											undefined,
											fixture.requestFn("GET"),
										)
									).status,
								).toBe(200);
								await pool.query(
									"ALTER TABLE rate_limit RENAME TO unavailable_rate_limit",
								);
								const unavailable = await invokeServerRouteTestFn(
									FilesRoute,
									fileRequestFn(),
								);
								expect(unavailable.status).toBe(503);
								expect(unavailable.headers.get("retry-after")).toBe("5");
								expect(signFx).not.toHaveBeenCalled();
								expect(
									(
										await fixture.invokeFn(
											fixture.auth.authSessionFn,
											undefined,
											fixture.requestFn("GET"),
										)
									).status,
								).toBe(200);
								expect(
									(await fixture.invokeFn(fixture.auth.authLogoutFn)).status,
								).toBe(200);
							} finally {
								await fixture.runtime.dispose();
							}
						}),
					),
				),
			),
		);
	});
});

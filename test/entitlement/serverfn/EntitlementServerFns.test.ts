import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";

it("returns the admitted account's current projection only after reconciliation in the same request", async () => {
	const fixture = await createCloudFixtureFn({
		mockUserAdmission: true,
	});
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const rows = [
		{
			product: "prod_owned",
			code: "serakki",
			feature: "studio",
		},
	];
	const order: string[] = [];
	const syncFn = vi.spyOn(cloud, "syncEntitlementsFx").mockImplementation(() =>
		Effect.sync(() => {
			order.push("sync");
		}),
	);
	const readFn = vi.spyOn(cloud, "readEntitlementsFx").mockImplementation(() =>
		Effect.sync(() => {
			order.push("read");
			return rows;
		}),
	);
	const response = await fixture.invokeFn(fixture.stripe.syncEntitlementsFn, {
		user: randomUUID(),
		customer: "cus_foreign",
	});
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(await response.json()).toEqual(rows);
	expect(order).toEqual([
		"sync",
		"read",
	]);
	expect(syncFn).toHaveBeenCalledExactlyOnceWith(fixture.user);
	expect(readFn).toHaveBeenCalledExactlyOnceWith(fixture.user);
	readFn.mockReturnValueOnce(Effect.fail(new Error("private projection read failure")));
	const failed = await fixture.invokeFn(fixture.stripe.syncEntitlementsFn);
	expect(failed.status).toBe(503);
	expect(await failed.text()).not.toContain("private");
	expect(syncFn).toHaveBeenCalledTimes(2);
	expect(readFn).toHaveBeenCalledTimes(2);
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Account entitlement reads and reconciliation",
	() => {
		it("reads only the admitted SQL snapshot without Stripe I/O and preserves it when an authenticated refresh fails", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { pool, database, connectionString } = yield* createTestPostgresFx();
						const user = randomUUID();
						const other = randomUUID();
						yield* Effect.tryPromise(async () => {
							await pool.query(
								`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest($1::uuid[]) AS id`,
								[
									[
										user,
										other,
									],
								],
							);
							await database
								.insertInto("stripe")
								.values([
									{
										user,
										customer: "cus_own",
									},
									{
										user: other,
										customer: "cus_other",
									},
								])
								.execute();
							await database
								.insertInto("product")
								.values({
									user,
									customer: "cus_own",
									id: "prod_owned",
									code: "serakki",
								})
								.execute();
							await database
								.insertInto("entitlement")
								.values({
									user,
									product: "prod_owned",
									customer: "cus_own",
									feature: "studio",
								})
								.execute();
						});
						vi.stubEnv("STRIPE_API_KEY", "fixture-private-stripe-key");
						vi.stubEnv("APP_ENV", "fixture");
						const fixture = yield* Effect.acquireRelease(
							Effect.promise(() =>
								createCloudFixtureFn({
									connectionString,
									user,
								}),
							),
							(fixture) => Effect.promise(() => fixture.runtime.dispose()),
						);
						const nativeFetchFn = vi.fn<typeof fetch>(
							async () =>
								new Response("private fixture failure", {
									status: 503,
								}),
						);
						vi.stubGlobal("fetch", nativeFetchFn);
						const readFn = () =>
							fixture.invokeFn(
								fixture.stripe.readEntitlementsFn,
								{
									user: other,
									customer: "cus_other",
								},
								fixture.requestFn("GET"),
							);
						const own = yield* Effect.promise(readFn);
						expect(own.status).toBe(200);
						expect(own.headers.get("cache-control")).toBe("no-store");
						expect(yield* Effect.promise(() => own.json())).toEqual([
							{
								product: "prod_owned",
								code: "serakki",
								feature: "studio",
							},
						]);
						fixture.state.user = other;
						expect(yield* Effect.promise(async () => (await readFn()).json())).toEqual(
							[],
						);
						fixture.state.user = user;
						expect(nativeFetchFn).not.toHaveBeenCalled();
						const failed = yield* Effect.promise(() =>
							fixture.invokeFn(fixture.stripe.syncEntitlementsFn),
						);
						expect(failed.status).toBe(503);
						expect(yield* Effect.promise(() => failed.text())).not.toMatch(
							/private|cus_own/,
						);
						expect(nativeFetchFn).toHaveBeenCalledTimes(1);
						expect((yield* Effect.promise(readFn)).status).toBe(200);
						expect(
							yield* Effect.tryPromise(() =>
								database.selectFrom("entitlement").select("feature").execute(),
							),
						).toEqual([
							{
								feature: "studio",
							},
						]);
						expect(
							(yield* Effect.promise(() =>
								fixture.invokeFn(
									fixture.stripe.syncEntitlementsFn,
									undefined,
									fixture.requestFn("POST", "https://evil.test"),
								),
							)).status,
						).toBe(403);
						fixture.state.mode = "none";
						expect((yield* Effect.promise(readFn)).status).toBe(401);
						expect(
							(yield* Effect.promise(() =>
								fixture.invokeFn(fixture.stripe.syncEntitlementsFn),
							)).status,
						).toBe(401);
						expect(nativeFetchFn).toHaveBeenCalledTimes(1);
					}),
				),
				{
					signal: AbortSignal.timeout(12_000),
				},
			);
		});
	},
);

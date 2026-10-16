import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Stripe account reads", () => {
	it("resolves only the live session Customer through real SQL, creates nothing and fails closed on provider errors", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database, connectionString } = yield* createTestPostgresFx();
					const user = randomUUID();
					const other = randomUUID();
					yield* Effect.tryPromise(() =>
						pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1, $2]::uuid[]) AS id`,
							[
								user,
								other,
							],
						),
					);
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
					const customers: (string | null)[] = [];
					let failed = false;
					vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0]) => {
						const url = new URL(
							input instanceof Request ? input.url : input.toString(),
						);
						expect(url.hostname).toBe("api.stripe.com");
						customers.push(url.searchParams.get("customer"));
						if (failed)
							return Response.json(
								{
									error: "fixture-private-stripe-key cus_foreign",
								},
								{
									status: 503,
								},
							);
						expect(url.pathname).toBe("/v1/checkout/sessions");
						return Response.json({
							object: "list",
							data: [],
							has_more: false,
						});
					});
					const { stripeLicensesFn } = yield* Effect.promise(
						() => import("~/stripe/serverfn/StripeServerFns"),
					);
					const readFn = () =>
						fixture.invokeFn(
							stripeLicensesFn,
							{
								user: other,
								customer: "cus_foreign",
							},
							fixture.requestFn("GET"),
						);
					const empty = yield* Effect.promise(readFn);
					expect(empty.status).toBe(200);
					expect(yield* Effect.promise(() => empty.json())).toEqual([]);
					expect(customers).toEqual([]);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("stripe").selectAll().execute(),
						),
					).toEqual([]);
					yield* Effect.tryPromise(() =>
						database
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
							.execute(),
					);
					const owned = yield* Effect.promise(readFn);
					expect(owned.status).toBe(200);
					expect(owned.headers.get("cache-control")).toBe("no-store");
					expect(customers).toEqual([
						"cus_own",
					]);
					fixture.state.user = other;
					expect((yield* Effect.promise(readFn)).status).toBe(200);
					expect(customers).toEqual([
						"cus_own",
						"cus_other",
					]);
					failed = true;
					const unavailable = yield* Effect.promise(readFn);
					expect(unavailable.status).toBe(503);
					expect(unavailable.headers.get("cache-control")).toBe("no-store");
					expect(yield* Effect.promise(() => unavailable.text())).not.toContain(
						"fixture-private",
					);
					fixture.state.mode = "none";
					expect((yield* Effect.promise(readFn)).status).toBe(401);
					expect(customers).toHaveLength(3);
				}),
			),
			{
				signal: AbortSignal.timeout(8_000),
			},
		);
	});
});

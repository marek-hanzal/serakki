import { Clock, Effect } from "effect";
import { parseSetCookieHeader } from "better-auth/cookies";
import { describe, expect, it } from "vitest";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Registration acceptance settlement",
	() => {
		it("carries the checkbox time through the email flow, records only account/time, retains first acceptance on retry and follows Auth deletion", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const {
							requestRegistrationFn,
							completeRegistrationFn,
							database,
							user,
							state,
							acceptance,
							pool,
						} = yield* createFixtureFx;
						state.receipt = undefined;
						const sent = yield* Effect.promise(async () =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
							}),
						);
						state.receipt = sent.headers
							.getSetCookie()
							.map(
								(cookie) =>
									parseSetCookieHeader(cookie).get(
										"__Secure-serakki.registration",
									)?.value,
							)
							.find((value) => value !== undefined);
						expect(state.receipt).toBeDefined();
						const agreed = yield* acceptance.readFx(
							state.receipt,
							"player@example.test",
						);
						expect(
							yield* Effect.tryPromise(() =>
								database.selectFrom("user_terms").selectAll().execute(),
							),
						).toEqual([]);
						expect(
							(yield* Effect.promise(async () => completeRegistrationFn())).status,
						).toBe(200);
						expect(agreed).toEqual({
							at: expect.any(Date),
						});
						const clock = yield* Clock.Clock;
						const later = agreed.at.getTime() + 1000;
						state.receipt = yield* acceptance
							.issueFx({
								email: "player@example.test",
							})
							.pipe(
								Effect.provideService(Clock.Clock, {
									...clock,
									currentTimeMillis: Effect.succeed(later),
								}),
							);
						expect(
							(yield* Effect.promise(async () => completeRegistrationFn())).status,
						).toBe(200);
						expect(
							yield* Effect.tryPromise(() =>
								database.selectFrom("user_terms").selectAll().execute(),
							),
						).toEqual([
							{
								user,
								at: agreed.at,
							},
						]);
						expect(
							yield* readUserRolesFx({
								database,
								user,
							}),
						).toEqual([
							"user",
						]);
						yield* Effect.tryPromise(() =>
							pool.query('DELETE FROM auth."user" WHERE id = $1', [
								user,
							]),
						);
						expect(
							yield* Effect.tryPromise(() =>
								database.selectFrom("user_terms").selectAll().execute(),
							),
						).toEqual([]);
					}),
				),
			);
		});
		it("rejects missing, tampered, expired and other-email receipts without recording acceptance or granting a role", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { completeRegistrationFn, database, user, state, acceptance } =
							yield* createFixtureFx;
						const other = yield* acceptance.issueFx({
							email: "other@example.test",
						});
						const clock = yield* Clock.Clock;
						const expired = yield* acceptance
							.issueFx({
								email: "player@example.test",
							})
							.pipe(
								Effect.provideService(Clock.Clock, {
									...clock,
									currentTimeMillis: Effect.succeed(1000),
								}),
							);
						for (const receipt of [
							undefined,
							`${state.receipt}tampered`,
							other,
							expired,
						]) {
							state.receipt = receipt;
							expect(
								(yield* Effect.promise(async () => completeRegistrationFn()))
									.status,
							).toBe(401);
						}
						expect(
							yield* readUserRolesFx({
								database,
								user,
							}),
						).toEqual([]);
						expect(
							yield* Effect.tryPromise(() =>
								database.selectFrom("user_terms").selectAll().execute(),
							),
						).toEqual([]);
					}),
				),
			);
		});
	},
);

import { Clock, Effect } from "effect";
import { parseSetCookies } from "@neondatabase/auth/server";
import { describe, expect, it } from "vitest";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { createFixtureFx } from "./RegistrationServerFns.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Registration acceptance settlement",
	() => {
		it("carries the actually accepted version/time through the email flow, retains first acceptance on retry and follows Auth deletion", async () => {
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
							termsVersion,
							upstreamFn,
						} = yield* createFixtureFx;
						state.receipt = undefined;
						const stale = yield* Effect.promise(async () =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
								version: "2026-01-01",
							}),
						);
						expect(stale.status).toBe(409);
						expect(upstreamFn).not.toHaveBeenCalled();
						const sent = yield* Effect.promise(async () =>
							requestRegistrationFn({
								email: "player@example.test",
								terms: true,
								version: termsVersion,
							}),
						);
						state.receipt = sent.headers
							.getSetCookie()
							.flatMap((cookie) => parseSetCookies(cookie))
							.find(
								(cookie) => cookie.name === "__Secure-serakki.registration",
							)?.value;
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
						const clock = yield* Clock.Clock;
						const later = Date.now() + 1000;
						state.receipt = yield* acceptance
							.issueFx({
								email: "player@example.test",
								version: termsVersion,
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
								...agreed,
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
							pool.query('DELETE FROM neon_auth."user" WHERE id = $1', [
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
						const {
							completeRegistrationFn,
							database,
							user,
							state,
							acceptance,
							termsVersion,
						} = yield* createFixtureFx;
						const other = yield* acceptance.issueFx({
							email: "other@example.test",
							version: termsVersion,
						});
						const clock = yield* Clock.Clock;
						const expired = yield* acceptance
							.issueFx({
								email: "player@example.test",
								version: termsVersion,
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

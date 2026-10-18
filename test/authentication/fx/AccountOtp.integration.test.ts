import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { getRouter } from "~/router";
import { verifyHostedAccountOtpFx } from "~/authentication/fx/verifyHostedAccountOtpFx";
import { createFixtureFx, origin } from "./NativeAuth.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Account OTP admission", () => {
	it("keeps login from registering an unknown account and admits the registration code in any browser", async () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const { message } = yield* Effect.promise(() => fixture.startFn());
					if (!message) throw new Error("Missing code.");
					const input = {
						email: message.email,
						otp: message.otp,
						return: "https://foreign.test/steal",
					};
					const props = {
						auth: fixture.auth,
						database: fixture.database,
						router: getRouter(),
						origin,
						signal: new AbortController().signal,
					};
					const login = yield* verifyHostedAccountOtpFx({
						...props,
						input: {
							...input,
							intent: "login",
						},
					});
					expect(login.response.status).toBe(400);
					expect(
						(yield* Effect.promise(() =>
							fixture.pool.query('SELECT count(*) FROM auth."user"'),
						)).rows[0].count,
					).toBe("0");
					const signup = yield* verifyHostedAccountOtpFx({
						...props,
						input: {
							...input,
							intent: "registration",
						},
					});
					expect(signup.response.status).toBe(200);
					expect(new URL(signup.destination ?? "").pathname).toBe("/my/welcome");
					expect(new URL(signup.destination ?? "").searchParams.get("return")).toBe(
						`${origin}/my/serapacks`,
					);
					expect(
						(yield* fixture.auth.readSessionFx(
							fixture.requestFn(fixture.cookieFn(signup.response)),
						)).user.email,
					).toBe(message.email);
					const next = yield* Effect.promise(() => fixture.startFn());
					if (!next.message) throw new Error("Missing next code.");
					const admitted = yield* verifyHostedAccountOtpFx({
						...props,
						input: {
							email: message.email,
							otp: next.message.otp,
							intent: "login",
							return: "/my/welcome?return=%2Fmy%2Fserapacks",
						},
					});
					expect(admitted.response.status).toBe(200);
					expect(admitted.destination).toBe(
						`${origin}/my/welcome?return=%2Fmy%2Fserapacks`,
					);
				}),
			),
		));
	it("exhausts wrong-code attempts without extending expiry and requires a fresh code", async () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const { message } = yield* Effect.promise(() => fixture.startFn());
					if (!message) throw new Error("Missing code.");
					const wrong = {
						...message,
						otp: message.otp === "000000" ? "111111" : "000000",
					};
					const before = (yield* Effect.promise(() =>
						fixture.pool.query('SELECT "expiresAt" FROM auth.verification'),
					)).rows[0].expiresAt;
					for (let index = 0; index < 3; index++)
						expect((yield* Effect.promise(() => fixture.verifyFn(wrong))).status).toBe(
							400,
						);
					expect(
						(yield* Effect.promise(() =>
							fixture.pool.query('SELECT "expiresAt" FROM auth.verification'),
						)).rows[0].expiresAt,
					).toEqual(before);
					expect((yield* Effect.promise(() => fixture.verifyFn(message))).status).toBe(
						403,
					);
					const fresh = yield* Effect.promise(() => fixture.startFn());
					if (!fresh.message) throw new Error("Missing fresh code.");
					expect(
						(yield* Effect.promise(() => fixture.verifyFn(fresh.message!))).status,
					).toBe(200);
				}),
			),
		));
});

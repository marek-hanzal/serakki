import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createAuthMailFx } from "~/authentication-mail/fx/createAuthMailFx";
import type { AuthMail } from "~/authentication-mail/service/AuthMail";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Native Auth mail delivery", () => {
	it("retries one generated code inside one admission, propagates exhausted/permanent failure and rejects the sixth request without another code or send", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool } = yield* createTestPostgresFx();
					yield* Effect.promise(() =>
						pool.query(
							'INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $2, $3, true, now(), now())',
							[
								randomUUID(),
								"Player",
								"player@example.test",
							],
						),
					);
					const origin = "https://dev.serakki.test";
					const fetchFn = vi.fn<typeof fetch>(async () =>
						Response.json({
							id: "resend-auth",
						}),
					);
					const mail = yield* createAuthMailFx({
						origin,
						apiKey: "synthetic-key",
						sender: "auth@dev.serakki.test",
						name: "Serakki Dev",
						fetchFn,
					});
					const messages: AuthMail.Message[] = [];
					const auth = yield* createHostedAuthFx({
						database,
						origin,
						secret: "native-auth-mail-secret-at-least-32-characters",
						sendFn: async (message) => {
							// Delivery must observe the committed code through another pool connection.
							expect(
								(await pool.query("SELECT id FROM auth.verification")).rows,
							).toHaveLength(1);
							messages.push(message);
							await Effect.runPromise(mail.sendFx(message));
						},
					});
					const requestFx = () =>
						requestHostedLoginFx({
							auth,
							database,
							input: {
								email: "player@example.test",
							},
							myOrigin: origin,
							apiOrigin: origin,
							signal: new AbortController().signal,
						}).pipe(Effect.result);
					for (const status of [
						429,
						503,
					]) {
						fetchFn.mockClear();
						fetchFn.mockResolvedValueOnce(
							new Response(null, {
								status,
							}),
						);
						expect((yield* requestFx())._tag).toBe("Success");
						expect(fetchFn).toHaveBeenCalledTimes(2);
						const first = fetchFn.mock.calls[0][1];
						const retry = fetchFn.mock.calls[1][1];
						expect(retry?.body).toBe(first?.body);
						expect(retry?.headers).toEqual(first?.headers);
						expect(String(first?.body)).toContain(messages.at(-1)?.otp);
						const budget = yield* Effect.promise(() =>
							pool.query("SELECT count FROM auth.rate"),
						);
						expect(budget.rows[0]?.count).toBe(messages.length);
						const tokens = yield* Effect.promise(() =>
							pool.query("SELECT count(*) FROM auth.verification"),
						);
						expect(Number(tokens.rows[0]?.count)).toBe(1);
					}
					expect(messages).toHaveLength(2);
					for (const status of [
						429,
						503,
						401,
					]) {
						fetchFn.mockClear();
						fetchFn.mockImplementation(
							async () =>
								new Response(null, {
									status,
								}),
						);
						expect(yield* requestFx()).toMatchObject({
							_tag: "Failure",
							failure: {
								_tag: "HostedAuthError",
								reason: "unavailable",
							},
						});
						expect(fetchFn).toHaveBeenCalledTimes(status === 401 ? 1 : 3);
					}
					expect(messages).toHaveLength(5);
					fetchFn.mockClear();
					const before = yield* Effect.promise(() =>
						pool.query('SELECT count, "lastRequest" FROM auth.rate'),
					);
					expect(before.rows[0]?.count).toBe(5);
					const verification = yield* Effect.promise(() =>
						pool.query("SELECT * FROM auth.verification"),
					);
					expect(yield* requestFx()).toMatchObject({
						_tag: "Failure",
						failure: {
							reason: "unavailable",
						},
					});
					expect(fetchFn).not.toHaveBeenCalled();
					expect(messages).toHaveLength(5);
					expect(
						(yield* Effect.promise(() =>
							pool.query('SELECT count, "lastRequest" FROM auth.rate'),
						)).rows,
					).toEqual(before.rows);
					expect(
						(yield* Effect.promise(() => pool.query("SELECT * FROM auth.verification")))
							.rows,
					).toEqual(verification.rows);
				}),
			),
		);
	});
});

import { Effect, Exit } from "effect";
import type { KyselyPlugin, QueryId } from "kysely";
import { describe, expect, it, vi } from "vitest";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createFixtureFx, origin, secret } from "./NativeAuth.test/fixture";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Account OTP replacement", () => {
	it("keeps a newly minted code authoritative when another instance restores a wrong attempt", async () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const initial = yield* Effect.promise(() => fixture.startFn());
					if (!initial.message) throw new Error("Missing initial code.");
					const message = initial.message;
					const consumed = Promise.withResolvers<void>();
					const release = Promise.withResolvers<void>();
					let consumeId: QueryId | undefined;
					const verifier = yield* createHostedAuthFx({
						database: fixture.database.withPlugin({
							transformQuery({ node, queryId }) {
								if (node.kind === "DeleteQueryNode" && node.returning)
									consumeId = queryId;
								return node;
							},
							async transformResult({ result, queryId }) {
								if (queryId === consumeId && result.rows.length > 0) {
									consumed.resolve();
									await release.promise;
								}
								return result;
							},
						} satisfies KyselyPlugin),
						origin,
						secret,
					});
					yield* Effect.promise(async () => {
						const pending = Effect.runPromise(
							verifier.requestFx(
								"sign-in/email-otp",
								new Request(`${origin}/api/auth/verify`, {
									method: "POST",
									headers: {
										Origin: origin,
										"Content-Type": "application/json",
									},
									body: JSON.stringify({
										email: message.email.toUpperCase(),
										otp: message.otp === "000000" ? "111111" : "000000",
									}),
								}),
							),
						);
						let minted = false;
						// The second Auth instance must either finish (the old bug) or wait in PostgreSQL.
						const fresh = consumed.promise
							.then(() => fixture.startFn())
							.then((result) => {
								minted = true;
								return result;
							});
						try {
							await vi.waitFor(async () => {
								const locks = await fixture.pool.query<{
									waiting: string;
								}>(
									"SELECT count(*) AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())",
								);
								expect(minted || Number(locks.rows[0]?.waiting) === 1).toBe(true);
							});
						} finally {
							consumed.resolve();
							release.resolve();
							await Promise.allSettled([
								pending,
								fresh,
							]);
						}
						expect((await pending).status).toBe(400);
						const next = await fresh;
						if (!next.message) throw new Error("Missing replacement code.");
						expect(next.response.status).toBe(200);
						const rows = await fixture.pool.query(
							"SELECT value FROM auth.verification",
						);
						expect(rows.rows).toHaveLength(1);
						expect((await fixture.verifyFn(next.message)).status).toBe(200);
						expect((await fixture.verifyFn(next.message)).status).toBe(400);
						expect((await fixture.verifyFn(message)).status).toBe(400);
					});
				}),
			),
		));
	it("does not mint a cancelled replacement after waiting for another instance's transaction", async () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const inserted = Promise.withResolvers<void>();
					const release = Promise.withResolvers<void>();
					let insertId: QueryId | undefined;
					const sendFn = vi.fn(async () => {});
					const issuer = yield* createHostedAuthFx({
						database: fixture.database.withPlugin({
							transformQuery({ node, queryId }) {
								if (node.kind === "InsertQueryNode" && node.returning)
									insertId = queryId;
								return node;
							},
							async transformResult({ result, queryId }) {
								if (queryId === insertId && result.rows.length > 0) {
									inserted.resolve();
									await release.promise;
								}
								return result;
							},
						} satisfies KyselyPlugin),
						origin,
						secret,
						sendFn,
					});
					const requestFn = (signal?: AbortSignal) =>
						new Request(`${origin}/api/auth/login`, {
							method: "POST",
							headers: {
								Origin: origin,
								"Content-Type": "application/json",
							},
							body: JSON.stringify({
								email: "player@example.test",
								type: "sign-in",
							}),
							signal,
						});
					yield* Effect.promise(async () => {
						const first = Effect.runPromise(
							issuer.requestFx("email-otp/send-verification-otp", requestFn()),
						);
						const controller = new AbortController();
						const second = inserted.promise.then(() =>
							Effect.runPromise(
								Effect.exit(
									fixture.auth.requestFx(
										"email-otp/send-verification-otp",
										requestFn(controller.signal),
									),
								),
							),
						);
						try {
							await vi.waitFor(async () => {
								const locks = await fixture.pool.query<{
									waiting: string;
								}>(
									"SELECT count(*) AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())",
								);
								expect(Number(locks.rows[0]?.waiting)).toBe(1);
							});
							controller.abort();
						} finally {
							inserted.resolve();
							release.resolve();
							await Promise.allSettled([
								first,
								second,
							]);
						}
						expect((await first).status).toBe(200);
						expect(Exit.isFailure(await second)).toBe(true);
						expect(sendFn).toHaveBeenCalledOnce();
						expect(fixture.messages).toEqual([]);
						const rows = await fixture.pool.query(
							"SELECT value FROM auth.verification",
						);
						expect(rows.rows).toHaveLength(1);
					});
				}),
			),
		));
	it("rolls back verification and account writes when the native handler returns an infrastructure failure", async () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx;
					const { message } = yield* Effect.promise(() => fixture.startFn());
					if (!message) throw new Error("Missing code.");
					const verifier = yield* createHostedAuthFx({
						database: fixture.database.withPlugin({
							transformQuery({ node }) {
								if (
									node.kind === "InsertQueryNode" &&
									node.into?.table.identifier.name === "session"
								)
									throw new Error("Session storage unavailable.");
								return node;
							},
							async transformResult({ result }) {
								return result;
							},
						} satisfies KyselyPlugin),
						origin,
						secret,
					});
					const result = yield* Effect.exit(
						verifier.requestFx(
							"sign-in/email-otp",
							new Request(`${origin}/api/auth/verify`, {
								method: "POST",
								headers: {
									Origin: origin,
									"Content-Type": "application/json",
								},
								body: JSON.stringify({
									email: message.email,
									otp: message.otp,
								}),
							}),
						),
					);
					expect(Exit.isFailure(result)).toBe(true);
					const accounts = yield* Effect.promise(() =>
						fixture.pool.query('SELECT id FROM auth."user"'),
					);
					expect(accounts.rows).toEqual([]);
					const sessions = yield* Effect.promise(() =>
						fixture.pool.query("SELECT id FROM auth.session"),
					);
					expect(sessions.rows).toEqual([]);
					expect((yield* Effect.promise(() => fixture.verifyFn(message))).status).toBe(
						200,
					);
				}),
			),
		));
});

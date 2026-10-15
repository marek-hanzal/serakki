import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { Deferred, Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neondatabase/auth/server";
import { createHostedApiFx } from "../../../web/api/src/fx/createHostedApiFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { assignLicenseFx } from "~/license/fx/assignLicenseFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const apiOrigin = "https://api.dev.serakki.test";
const myOrigin = "https://my.dev.serakki.test";
const gameOrigin = "https://game.dev.serakki.test";
const studioOrigin = "https://studio.dev.serakki.test";
const authBaseUrl = "https://managed.neon.test/auth";
const user = randomUUID();
const sessionCookie = `${NEON_AUTH_SESSION_COOKIE_NAME}=verified-session`;

const createApiFx = (connectionString = "postgresql://missing@127.0.0.1:1/missing") =>
	Effect.gen(function* () {
		for (const [key, value] of Object.entries({
			DATABASE_URL: connectionString,
			SERAKKI_MY_ORIGIN: myOrigin,
			SERAKKI_GAME_ORIGIN: gameOrigin,
			SERAKKI_STUDIO_ORIGIN: studioOrigin,
			SERAKKI_API_ORIGIN: apiOrigin,
			NEON_AUTH_BASE_URL: authBaseUrl,
			SERAKKI_AUTH_SECRET: "hosted-auth-test-secret-at-least-32-characters",
			SERAKKI_CATALOG_STORAGE: "[]",
		}))
			vi.stubEnv(key, value);
		vi.stubGlobal("__SERAKKI_TERMS_VERSION__", "2026-10-15");
		const state = {
			mode: "valid",
			sendStatus: 200,
		};
		const upstreamFn = vi.fn<typeof fetch>(async (input, init) => {
			const url = new URL(input instanceof Request ? input.url : input.toString());
			if (!url.href.startsWith(authBaseUrl)) throw new Error("Unexpected upstream");
			if (url.pathname.endsWith("sign-in/magic-link"))
				return Response.json(
					{
						status: true,
					},
					{
						status: state.sendStatus,
					},
				);
			if (url.pathname.endsWith("sign-out")) {
				state.mode = "none";
				return Response.json(null, {
					headers: {
						"Set-Cookie": `${NEON_AUTH_SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure`,
					},
				});
			}
			if (state.mode === "unavailable")
				return new Response(null, {
					status: 503,
				});
			if (
				state.mode === "none" ||
				!new Headers(init?.headers).get("cookie")?.includes(sessionCookie)
			)
				return Response.json(null);
			return Response.json({
				user: {
					id: user,
					email: "player@example.test",
					emailVerified: state.mode !== "unverified",
				},
				session: {
					userId: state.mode === "mismatch" ? "other" : user,
					expiresAt:
						state.mode === "expired"
							? "2020-01-01T00:00:00.000Z"
							: "2099-01-01T00:00:00.000Z",
				},
			});
		});
		vi.stubGlobal("fetch", upstreamFn);
		const app = yield* createHostedApiFx({
			publication: {
				games: [],
			},
			publicationHash: "a".repeat(64),
			runPromiseFn: Effect.runPromise,
		});
		const postFn = (path: string, body: unknown = {}, origin = myOrigin) =>
			app.request(`${apiOrigin}/api${path}`, {
				method: "POST",
				headers: {
					Origin: origin,
					Cookie: sessionCookie,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
			});
		return {
			app,
			state,
			upstreamFn,
			postFn,
		};
	});

it("admits only a current verified managed session before any product capability or database access", async () => {
	const { app, state, upstreamFn, postFn } = await Effect.runPromise(createApiFx());
	expect((await app.request(`${apiOrigin}/health`)).status).toBe(200);
	expect(upstreamFn).not.toHaveBeenCalled();
	for (const path of [
		"/games/list",
		"/saves/list",
		"/projects/list",
		"/preferences/read",
		"/client/open",
		"/publication/activate",
	]) {
		state.mode = "none";
		expect((await postFn(path)).status).toBe(401);
	}
	for (const [mode, status] of [
		[
			"expired",
			401,
		],
		[
			"unverified",
			401,
		],
		[
			"mismatch",
			401,
		],
		[
			"unavailable",
			503,
		],
		[
			"valid",
			200,
		],
	] as const) {
		state.mode = mode;
		const response = await postFn("/client/open");
		expect(response.status).toBe(status);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(response.headers.get("access-control-allow-origin")).toBe(myOrigin);
		expect(response.headers.get("access-control-allow-credentials")).toBe("true");
	}
	const session = await app.request(`${apiOrigin}/api/auth/session`, {
		headers: {
			Origin: studioOrigin,
			Cookie: sessionCookie,
		},
	});
	expect(await session.json()).toEqual({
		id: user,
		email: "player@example.test",
	});
	for (const [input] of upstreamFn.mock.calls) {
		const url = new URL(input instanceof Request ? input.url : input.toString());
		expect(url.searchParams.get("disableCookieCache")).toBe("true");
	}
	const logout = await postFn("/auth/logout");
	expect(logout.status).toBe(200);
	expect(logout.headers.get("set-cookie")).toContain("Max-Age=0");
	expect((await postFn("/client/open")).status).toBe(401);
});

it("gates live catalog reads on authentication and rejects unconfigured source URLs without acquiring PostgreSQL", async () => {
	const { app, state } = await Effect.runPromise(createApiFx());
	const url = `${apiOrigin}/api/catalog?url=${encodeURIComponent("https://unknown.example.test")}`;
	state.mode = "none";
	expect((await app.request(url)).status).toBe(401);
	state.mode = "valid";
	const response = await app.request(url, {
		headers: {
			Origin: myOrigin,
			Cookie: sessionCookie,
		},
	});
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({
		error: "Catalog source is not configured.",
	});
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(response.headers.get("access-control-allow-origin")).toBe(myOrigin);
});

it("cancels live S3 discovery when the incoming catalog request aborts through the deployed runtime entrypoint", async () => {
	await Effect.runPromise(createApiFx());
	vi.stubGlobal(
		"__SERAKKI_PUBLICATION_JSON__",
		JSON.stringify({
			games: [],
		}),
	);
	vi.stubGlobal("__SERAKKI_PUBLICATION_HASH__", "a".repeat(64));
	const started = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const disconnectedFn = vi.fn();
	const requests: string[] = [];
	const server = createServer((request, response) => {
		requests.push(request.url ?? "");
		if (request.url === "/bucket/catalog.json?x-id=GetObject") {
			response.once("close", disconnectedFn);
			Effect.runSync(Deferred.succeed(started, undefined));
			void Effect.runPromise(Deferred.await(release)).then(() =>
				response.end(
					JSON.stringify({
						serakki: SerakkiAppVersion,
						channel: "public",
					}),
				),
			);
			return;
		}
		response.end('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"/>');
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing S3 port.");
	vi.stubEnv(
		"SERAKKI_CATALOG_STORAGE",
		JSON.stringify([
			{
				url: "https://public.example.test",
				endpoint: `http://127.0.0.1:${address.port}`,
				region: "de",
				bucket: "bucket",
				key: "fixture-readonly-password",
			},
		]),
	);
	const { default: app } = await import("../../../web/api/src/main");
	const incoming = new AbortController();
	const response = app.request(
		new Request(
			`${apiOrigin}/api/catalog?url=${encodeURIComponent("https://public.example.test")}`,
			{
				headers: {
					Origin: myOrigin,
					Cookie: sessionCookie,
				},
				signal: incoming.signal,
			},
		),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		incoming.abort();
		await vi.waitFor(() => expect(disconnectedFn).toHaveBeenCalledOnce());
		expect((await response).status).toBe(503);
		expect(requests).toHaveLength(1);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await response;
		server.closeAllConnections();
		await new Promise<void>((resolveFn, rejectFn) =>
			server.close((error) => (error ? rejectFn(error) : resolveFn())),
		);
	}
});

it("allows exact credentialed product preflights and rejects foreign, null and missing mutation origins before auth", async () => {
	const { app, upstreamFn, postFn } = await Effect.runPromise(createApiFx());
	for (const origin of [
		myOrigin,
		gameOrigin,
		studioOrigin,
	]) {
		const preflight = await app.request(`${apiOrigin}/api/projects/list`, {
			method: "OPTIONS",
			headers: {
				Origin: origin,
				"Access-Control-Request-Method": "POST",
				"Access-Control-Request-Headers": "content-type,x-serakki-client",
			},
		});
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get("access-control-allow-origin")).toBe(origin);
		expect(preflight.headers.get("access-control-allow-credentials")).toBe("true");
	}
	for (const origin of [
		"https://foreign.test",
		"null",
		"https://my.dev.serakki.test.evil.test",
	]) {
		const response = await postFn("/client/open", {}, origin);
		expect(response.status).toBe(403);
		expect(response.headers.get("access-control-allow-origin")).toBeNull();
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(response.headers.get("x-content-type-options")).toBe("nosniff");
		expect(response.headers.get("x-frame-options")).toBe("DENY");
		expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	}
	expect(
		(
			await app.request(`${apiOrigin}/api/client/open`, {
				method: "POST",
			})
		).status,
	).toBe(403);
	expect(upstreamFn).not.toHaveBeenCalled();
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Hosted account entry", () => {
	it("returns only the verified caller's license windows, including scheduled grants", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool, connectionString } = yield* createTestPostgresFx();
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
					const { app, state } = yield* createApiFx(connectionString);
					const requestFn = async () =>
						app.request(`${apiOrigin}/api/licenses?user=${other}`, {
							headers: {
								Origin: myOrigin,
								Cookie: sessionCookie,
							},
						});
					state.mode = "none";
					expect((yield* Effect.promise(requestFn)).status).toBe(401);
					state.mode = "valid";
					const response = yield* Effect.promise(requestFn);
					expect(response.status).toBe(200);
					expect(response.headers.get("cache-control")).toBe("no-store");
					expect(response.headers.get("access-control-allow-origin")).toBe(myOrigin);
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

	it("sends login only for an existing managed account, restricts callback return origins and leaves grants untouched", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { pool, database, connectionString } = yield* createTestPostgresFx();
					yield* Effect.promise(() =>
						pool.query('ALTER TABLE neon_auth."user" ADD COLUMN email text'),
					);
					yield* Effect.promise(() =>
						pool.query('INSERT INTO neon_auth."user" (id, email) VALUES ($1, $2)', [
							user,
							"player@example.test",
						]),
					);
					const { app, upstreamFn, postFn } = yield* createApiFx(connectionString);
					for (const email of [
						"unknown@example.test",
						"player@example.test",
					]) {
						const response = yield* Effect.promise(async () =>
							postFn("/auth/login", {
								email,
								return: `${studioOrigin}/editor/example/editor/items/list/?sort=name`,
							}),
						);
						expect(response.status).toBe(200);
						expect(yield* Effect.promise(() => response.json())).toEqual({
							sent: true,
						});
					}
					expect(upstreamFn).toHaveBeenCalledTimes(1);
					const input = JSON.parse(String(upstreamFn.mock.calls[0]?.[1]?.body));
					expect(new URL(input.callbackURL).searchParams.get("return")).toBe(
						`${studioOrigin}/editor/example/editor/items/list/?sort=name`,
					);
					expect(input).not.toHaveProperty("newUserCallbackURL");
					for (const destination of [
						"https://evil.test/",
						`${myOrigin}/login/`,
						`https://user:secret@${new URL(studioOrigin).host}/`,
					]) {
						const callback = yield* Effect.promise(async () =>
							app.request(
								`${apiOrigin}/api/auth/callback?return=${encodeURIComponent(destination)}`,
								{
									headers: {
										Cookie: sessionCookie,
									},
								},
							),
						);
						expect(callback.headers.get("location")).toBe(`${myOrigin}/`);
					}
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
					const media = yield* Effect.promise(async () =>
						app.request(
							`${apiOrigin}/api/media/editor?${new URLSearchParams({
								projectId: JSON.stringify("missing"),
								resourceUid: JSON.stringify("missing"),
								version: "1",
							})}`,
						),
					);
					expect(media.status).toBe(404);
				}),
			),
		);
	});
});

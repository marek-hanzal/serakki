import { Effect } from "effect";
import { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

const origin = "https://dev.serakki.test";
const secret = "auth-dispatch-test-secret-at-least-32-characters";

const createDispatchFn = async (connectionString = "") => {
	vi.resetModules();
	for (const [key, value] of Object.entries({
		DATABASE_URL: connectionString,
		SERAKKI_APP_ORIGIN: origin,
		SERAKKI_AUTH_SECRET: secret,
		SERAKKI_CATALOG_STORAGE: "[]",
		TSS_DEV_SERVER: "true",
	}))
		vi.stubEnv(key, value);
	const [{ createStartHandler }, { cloudRuntime }] = await Promise.all([
		import("@tanstack/react-start/server"),
		import("~/application-backend/layer/CloudLayer"),
	]);
	return {
		runtime: cloudRuntime,
		fetchFn: createStartHandler(() => {
			throw new Error("An Auth protocol request must not render the application.");
		}),
	};
};

it("rejects HEAD before Auth admission at every native one-time protocol address", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const { runtime, fetchFn } = await createDispatchFn();
	try {
		for (const path of [
			"/api/auth/magic-link/verify?token=synthetic-one-time-token",
			"/api/auth/callback",
			"/api/registration/callback",
		]) {
			const response = await fetchFn(
				new Request(new URL(path, origin), {
					method: "HEAD",
				}),
			);
			expect(response.status).toBe(405);
			expect(response.headers.get("allow")).toBe("GET");
			expect(response.headers.getSetCookie()).toEqual([]);
		}
		expect(connectFn).not.toHaveBeenCalled();
	} finally {
		await runtime.dispose();
	}
});

it("does not expose native signup, magic-link request or raw session/logout routes", async () => {
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const { runtime, fetchFn } = await createDispatchFn();
	try {
		for (const path of [
			"/api/auth/sign-up/email",
			"/api/auth/sign-in/magic-link",
			"/api/auth/get-session",
			"/api/auth/sign-out",
		]) {
			for (const method of [
				"GET",
				"POST",
			]) {
				const response = await fetchFn(
					new Request(new URL(path, origin), {
						method,
						headers: {
							Origin: origin,
							"Content-Type": "application/json",
						},
						body:
							method === "POST"
								? JSON.stringify({
										email: "player@example.test",
									})
								: undefined,
					}),
				);
				expect(response.status).toBe(404);
				expect(response.headers.getSetCookie()).toEqual([]);
			}
		}
		expect(connectFn).not.toHaveBeenCalled();
	} finally {
		await runtime.dispose();
	}
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"native Auth protocol with PostgreSQL",
	() => {
		it("keeps a real token usable after HEAD and consumes it only on the admitted GET", async () => {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const { database, connectionString } = yield* createTestPostgresFx();
						const dispatch = yield* Effect.acquireRelease(
							Effect.promise(() => createDispatchFn(connectionString)),
							(value) => Effect.promise(() => value.runtime.dispose()),
						);
						const { createHostedAuthFx } = yield* Effect.promise(
							() => import("~/authentication/fx/createHostedAuthFx"),
						);
						let link: string | undefined;
						const auth = yield* createHostedAuthFx({
							database,
							origin,
							secret,
							sendFn: async ({ url }) => {
								link = url;
							},
						});
						const callback = `${origin}/api/auth/callback`;
						const requested = yield* auth.requestFx(
							"sign-in/magic-link",
							new Request(`${origin}/api/auth/sign-in/magic-link`, {
								method: "POST",
								headers: {
									Origin: origin,
									"Content-Type": "application/json",
								},
								body: JSON.stringify({
									email: "player@example.test",
									callbackURL: callback,
								}),
							}),
						);
						expect(requested.status).toBe(200);
						if (link === undefined) throw new Error("Missing native magic link.");
						const verify = link;
						const head = yield* Effect.promise(async () =>
							dispatch.fetchFn(
								new Request(verify, {
									method: "HEAD",
								}),
							),
						);
						expect(head.status).toBe(405);
						expect(head.headers.getSetCookie()).toEqual([]);
						const get = yield* Effect.promise(async () =>
							dispatch.fetchFn(new Request(verify)),
						);
						expect(get.status).toBe(302);
						expect(get.headers.get("location")).toBe(callback);
						const cookies = get.headers
							.getSetCookie()
							.map((cookie) => cookie.split(";")[0])
							.join("; ");
						expect(cookies).toContain("serakki.session_token=");
						const completed = yield* Effect.promise(async () =>
							dispatch.fetchFn(
								new Request(callback, {
									headers: {
										Cookie: cookies,
									},
								}),
							),
						);
						expect(completed.status).toBe(302);
						expect(completed.headers.get("location")).toBe(`${origin}/my/dashboard`);
						expect(completed.headers.get("cache-control")).toBe("no-store");
						expect(completed.headers.get("referrer-policy")).toBe("no-referrer");
						const replay = yield* Effect.promise(async () =>
							dispatch.fetchFn(new Request(verify)),
						);
						expect(replay.status).toBe(302);
						expect(
							new URL(replay.headers.get("location") ?? "").searchParams.has("error"),
						).toBe(true);
						expect(replay.headers.getSetCookie()).toEqual([]);
					}),
				),
			);
		});
	},
);

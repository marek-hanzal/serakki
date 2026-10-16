import { Effect } from "effect";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import type { HostedAuth } from "~/authentication/type/HostedAuth";

// Native identity and SQL budgets have independent proofs; isolate actual HTTP method dispatch.
vi.mock("~/application-backend/fx/admitCloudUserRequestFx", () => ({
	admitCloudUserRequestFx: () => Effect.void,
}));
const origin = "https://dev.serakki.test";
const sessionCookie = "__Secure-serakki.session_token=synthetic-session";
const createFixtureFn = async () => {
	vi.resetModules();
	for (const [key, value] of Object.entries({
		DATABASE_URL: "",
		SERAKKI_APP_ORIGIN: origin,
		SERAKKI_AUTH_SECRET: "method-test-secret-at-least-32-characters",
		SERAKKI_CATALOG_STORAGE: "[]",
		TSS_DEV_SERVER: "true",
		SERAKKI_USER_DATA_STORAGE: JSON.stringify({
			endpoint: "https://storage.example.test",
			region: "de",
			bucket: "users",
			accessKeyId: "synthetic",
			secretAccessKey: "synthetic",
		}),
	}))
		vi.stubEnv(key, value);
	const sessionFn = vi.fn<HostedAuth["readSessionFx"]>(() =>
		Effect.succeed({
			user: {
				id: "alice",
				email: "player@example.test",
			},
			cookies: [],
		}),
	);
	vi.doMock("~/authentication/fx/createHostedAuthFx", () => ({
		createHostedAuthFx: () =>
			Effect.succeed({
				configured: true,
				readSessionFx: sessionFn,
				requestFx: () => {
					throw new Error("Unexpected token operation.");
				},
				callbackFx: ({ errorUrl }: Parameters<HostedAuth["callbackFx"]>[0]) =>
					Effect.succeed(
						new Response(null, {
							status: 302,
							headers: {
								Location: errorUrl,
							},
						}),
					),
			} satisfies HostedAuth),
	}));
	const [{ default: app }, { cloudRuntime }] = await Promise.all([
		import("~/server"),
		import("~/application-backend/layer/CloudLayer"),
	]);
	return {
		app,
		sessionFn,
		disposeFn: () => cloudRuntime.dispose(),
	};
};

it("rejects native auth HEAD and ignores forged method headers on callback GET requests", async () => {
	const fixture = await createFixtureFn();
	try {
		for (const path of [
			"/api/auth/magic-link/verify",
			"/api/auth/callback",
			"/api/registration/callback",
		]) {
			const response = await fixture.app.fetch(
				new Request(`${origin}${path}?token=synthetic-token`, {
					method: "HEAD",
				}),
			);
			expect.soft(response.status).toBe(405);
			expect.soft(response.headers.get("allow")).toBe("GET");
			expect.soft(response.headers.get("location")).toBeNull();
			expect.soft(response.headers.getSetCookie()).toEqual([]);
		}
		expect(fixture.sessionFn).not.toHaveBeenCalled();
		for (const [path, destination] of [
			[
				"/api/auth/callback",
				"/login/link-expired",
			],
			[
				"/api/registration/callback",
				"/register/link-expired",
			],
		]) {
			const response = await fixture.app.fetch(
				new Request(`${origin}${path}?error=synthetic`, {
					headers: {
						"X-Serakki-Method": "HEAD",
					},
				}),
			);
			expect(response.status).toBe(302);
			const location = new URL(response.headers.get("location") ?? "");
			expect(location.origin).toBe(origin);
			expect(location.pathname).toBe(destination);
			expect(response.headers.getSetCookie()).toEqual([]);
		}
		expect(fixture.sessionFn).not.toHaveBeenCalled();
	} finally {
		await fixture.disposeFn();
	}
});

it("signs the explicit stat address as HEAD and keeps forged headers from changing file GET or metadata POST", async () => {
	vi.useFakeTimers({
		toFake: [
			"Date",
		],
	});
	vi.setSystemTime(new Date("2026-10-16T18:00:00.000Z"));
	const fixture = await createFixtureFn();
	try {
		const url = `${origin}/api/my/files?path=game/saves/one.serasave`;
		const native = await fixture.app.fetch(
			new Request(url, {
				method: "HEAD",
				headers: {
					Cookie: sessionCookie,
				},
			}),
		);
		const statUrl = `${origin}/api/my/stat?path=game/saves/one.serasave`;
		const statGet = await fixture.app.fetch(
			new Request(statUrl, {
				headers: {
					Cookie: sessionCookie,
				},
			}),
		);
		const statHead = await fixture.app.fetch(
			new Request(statUrl, {
				method: "HEAD",
				headers: {
					Cookie: sessionCookie,
				},
			}),
		);
		const get = await fixture.app.fetch(
			new Request(url, {
				headers: {
					Cookie: sessionCookie,
				},
			}),
		);
		const forged = await fixture.app.fetch(
			new Request(url, {
				headers: {
					Cookie: sessionCookie,
					"X-Serakki-Method": "HEAD",
				},
			}),
		);
		for (const response of [
			native,
			statGet,
			statHead,
			get,
			forged,
		])
			expect(response.status).toBe(307);
		expect(statGet.headers.get("location")).toBe(native.headers.get("location"));
		expect(statHead.headers.get("location")).toBe(native.headers.get("location"));
		expect(forged.headers.get("location")).toBe(get.headers.get("location"));
		expect(get.headers.get("location")).not.toBe(native.headers.get("location"));
		expect(new URL(statGet.headers.get("location") ?? "").pathname).toBe(
			"/users/alice/game/saves/one.serasave",
		);
		const rejected = await fixture.app.fetch(
			new Request(statUrl, {
				method: "POST",
				headers: {
					Cookie: sessionCookie,
					Origin: origin,
				},
			}),
		);
		expect(rejected.status).toBe(405);
		expect(rejected.headers.get("allow")).toBe("GET, HEAD");
		const post = await fixture.app.fetch(
			new Request(`${origin}/api/my/files`, {
				method: "POST",
				headers: {
					Cookie: sessionCookie,
					Origin: origin,
					"X-Serakki-Method": "HEAD",
				},
				body: JSON.stringify({
					action: "write",
					path: "game/saves/one.serasave",
					size: 3,
				}),
			}),
		);
		expect(post.status).toBe(200);
		expect(await post.json()).toMatchObject({
			method: "PUT",
			prefix: "alice/",
		});
	} finally {
		await fixture.disposeFn();
		vi.useRealTimers();
	}
});

it("correlates parallel Auth and storage requests across native Start and separate Effect roots", async () => {
	vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://files.example.test");
	vi.stubEnv("SERAKKI_USER_DATA_KEY", "private-test-signing-key");
	const fixture = await createFixtureFn();
	const output = vi.spyOn(console, "log").mockImplementation(() => {});

	try {
		const requests = [
			"first",
			"second",
		].map((name) =>
			fixture.app.fetch(
				new Request(`${origin}/api/my/storage?path=private-${name}&token=private-token`, {
					headers: {
						"X-Request-Id": "forged",
						Cookie: sessionCookie,
					},
				}),
			),
		);
		const responses = await Promise.all(requests);
		expect(responses.map((response) => response.status)).toEqual([
			200,
			200,
		]);
		const schema = z.object({
			message: z.object({
				operation: z.string(),
				requestId: z.string(),
				route: z.string().optional(),
				status: z.number().optional(),
			}),
		});
		const records = output.mock.calls.map(
			([line]) => schema.parse(JSON.parse(String(line))).message,
		);
		const ids = new Set(records.map((record) => record.requestId));
		expect(ids.size).toBe(2);
		for (const requestId of ids) {
			expect(requestId).toMatch(/^[a-f0-9]{32}$/);
			expect(
				records
					.filter((record) => record.requestId === requestId)
					.map((record) => record.operation),
			).toEqual([
				"auth.session",
				"bunny.cdn-sign",
				"http.response",
			]);
			expect(
				records.find(
					(record) =>
						record.requestId === requestId && record.operation === "http.response",
				),
			).toMatchObject({
				route: "/api/my/*",
				status: 200,
			});
		}
		expect(JSON.stringify(output.mock.calls)).not.toMatch(/private-|forged|session_token/);
	} finally {
		await fixture.disposeFn();
		output.mockRestore();
	}
});

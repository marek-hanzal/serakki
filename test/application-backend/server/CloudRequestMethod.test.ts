import { Effect, ManagedRuntime } from "effect";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import type { CloudHost } from "~/application-backend/type/CloudHost";
import { type HostedAuth } from "~/authentication/type/HostedAuth";
import { DocumentAccountHeader } from "~/authentication/constant/DocumentAccountHeader";
// Native identity and SQL budgets have independent proofs; isolate actual HTTP method dispatch.
vi.mock("~/entitlement/fx/readEntitlementsFx", () => ({
	readEntitlementsFx: () =>
		Effect.succeed(
			[
				"studio",
				"serakki",
			].map((feature) => ({
				product: "prod_fixture",
				code: "fixture",
				feature,
			})),
		),
}));

vi.mock("~/application-backend/fx/admitCloudUserRequestFx", () => ({
	admitCloudUserRequestFx: () => Effect.void,
}));
// Native Start receives a built route graph in production; compile the source graph before request assertions.
vi.stubEnv("TSS_DEV_SERVER", "true");
await import("~/router");

const origin = "https://dev.serakki.test";
const accountHeaders = {
	Cookie: "__Secure-serakki.session_token=synthetic-session",
	[DocumentAccountHeader]: encodeURIComponent(JSON.stringify("alice")),
};
// Native Start retains its router across fixture imports; every injected Auth owner reads the same test session.
const sessionState = vi.hoisted(() => ({
	user: "alice",
}));
const createFixtureFn = async () => {
	vi.resetModules();
	sessionState.user = "alice";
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
				id: sessionState.user,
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
			} satisfies HostedAuth),
	}));
	const { CloudLayer } = await import("~/application-backend/layer/CloudLayer");
	const runtime = ManagedRuntime.make(CloudLayer);
	const host: CloudHost = {
		runPromiseFn: runtime.runPromise,
	};
	vi.doMock("~/application-backend/fx/createCloudHostFx", () => ({
		createCloudHostFx: Effect.succeed(host),
	}));
	const { default: app } = await import("~/server");
	return {
		app: {
			fetch: (request: Parameters<typeof app.fetch>[0]) =>
				app.fetch(request, {
					context: undefined,
				}),
		},
		state: sessionState,
		sessionFn,
		disposeFn: () => runtime.dispose(),
	};
};

it("rejects stale document headers and lazy GET/HEAD constraints through native Start before issuing any B grant", async () => {
	const fixture = await createFixtureFn();
	try {
		fixture.state.user = "bob";
		for (const method of [
			"GET",
			"HEAD",
			"POST",
		]) {
			const query = new URLSearchParams({
				path: "studio/projects/a/music/theme.ogg",
				[DocumentAccountHeader]: accountHeaders[DocumentAccountHeader],
			});
			const request = new Request(`${origin}/api/my/files?${query}`, {
				method,
				headers:
					method === "POST"
						? {
								...accountHeaders,
								Origin: origin,
							}
						: {
								Cookie: accountHeaders.Cookie,
							},
				body:
					method === "POST"
						? JSON.stringify({
								action: "write",
								path: "game/saves/game/current.serasave",
								size: 1,
							})
						: undefined,
			});
			const response = await fixture.app.fetch(request);
			expect(response.status).toBe(409);
			expect(response.headers.get(DocumentAccountHeader)).toBe("changed");
			expect(response.headers.get("location")).toBeNull();
		}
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
		const url = `${origin}/api/my/files?path=game/saves/one/current.serasave`;
		const native = await fixture.app.fetch(
			new Request(url, {
				method: "HEAD",
				headers: {
					...accountHeaders,
				},
			}),
		);
		const statUrl = `${origin}/api/my/stat?path=game/saves/one/current.serasave`;
		const statGet = await fixture.app.fetch(
			new Request(statUrl, {
				headers: {
					...accountHeaders,
				},
			}),
		);
		const statHead = await fixture.app.fetch(
			new Request(statUrl, {
				method: "HEAD",
				headers: {
					...accountHeaders,
				},
			}),
		);
		const get = await fixture.app.fetch(
			new Request(url, {
				headers: {
					...accountHeaders,
				},
			}),
		);
		const forged = await fixture.app.fetch(
			new Request(url, {
				headers: {
					...accountHeaders,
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
			"/users/alice/game/saves/one/current.serasave",
		);
		const rejected = await fixture.app.fetch(
			new Request(statUrl, {
				method: "POST",
				headers: {
					...accountHeaders,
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
					...accountHeaders,
					Origin: origin,
					"X-Serakki-Method": "HEAD",
				},
				body: JSON.stringify({
					action: "write",
					path: "game/saves/one/current.serasave",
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
						...accountHeaders,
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
				"database.entitlements",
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

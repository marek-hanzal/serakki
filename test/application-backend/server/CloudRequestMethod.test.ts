import { Effect } from "effect";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neondatabase/auth/server";
import { expect, it, vi } from "vitest";

// Session and SQL budget admission have independent proofs; this fixture isolates
// the CDN-to-Start dispatch boundary without a database or network.
vi.mock("~/application-backend/fx/admitCloudUserRequestFx", () => ({
	admitCloudUserRequestFx: () => Effect.void,
}));

const origin = "https://dev.serakki.test";
const sessionCookie = `${NEON_AUTH_SESSION_COOKIE_NAME}=synthetic-session`;

const createFixtureFn = async () => {
	vi.resetModules();
	for (const [key, value] of Object.entries({
		DATABASE_URL: "",
		SERAKKI_APP_ORIGIN: origin,
		NEON_AUTH_BASE_URL: "https://managed.neon.test/app/auth",
		SERAKKI_AUTH_SECRET: "cloud-method-test-secret-at-least-32-characters",
		SERAKKI_CATALOG_STORAGE: "[]",
		SERAKKI_USER_DATA_STORAGE: JSON.stringify({
			endpoint: "https://storage.example.test",
			region: "de",
			bucket: "users",
			accessKeyId: "synthetic",
			secretAccessKey: "synthetic",
		}),
		TSS_DEV_SERVER: "true",
	}))
		vi.stubEnv(key, value);
	const upstreamFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		expect(url.origin).toBe("https://managed.neon.test");
		expect(url.pathname).toBe("/app/auth/get-session");
		expect(new Headers(init?.headers).get("cookie")).toContain(sessionCookie);
		return Response.json({
			user: {
				id: "alice",
				email: "player@example.test",
				emailVerified: true,
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-01T00:00:00.000Z",
			},
			session: {
				id: "session",
				token: "synthetic-session-token",
				userId: "alice",
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-01T00:00:00.000Z",
				expiresAt: "2099-01-01T00:00:00.000Z",
			},
		});
	});
	vi.stubGlobal("fetch", upstreamFn);
	const [{ default: app }, { cloudRuntime }] = await Promise.all([
		import("~/server"),
		import("~/application-backend/layer/CloudLayer"),
	]);
	return {
		app,
		upstreamFn,
		disposeFn: () => cloudRuntime.dispose(),
	};
};

it("rejects CDN-converted auth HEAD before opening a link or exchanging either callback verifier", async () => {
	const fixture = await createFixtureFn();
	try {
		for (const path of [
			"/api/auth/link",
			"/api/auth/callback",
			"/api/registration/callback",
		]) {
			const response = await fixture.app.fetch(
				new Request(`${origin}${path}?neon_auth_session_verifier=synthetic-verifier`, {
					headers: {
						"X-Serakki-Method": "HEAD",
					},
				}),
			);
			expect.soft(response.status).toBe(405);
			expect.soft(response.headers.get("allow")).toBe("GET");
			expect.soft(response.headers.get("location")).toBeNull();
			expect.soft(response.headers.getSetCookie()).toEqual([]);
		}
		expect(fixture.upstreamFn).not.toHaveBeenCalled();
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
				new Request(`${origin}${path}?error=synthetic`),
			);
			expect(response.status).toBe(302);
			const location = new URL(response.headers.get("location") ?? "");
			expect(location.origin).toBe(origin);
			expect(location.pathname).toBe(destination);
			expect(response.headers.getSetCookie()).toEqual([]);
		}
		expect(fixture.upstreamFn).not.toHaveBeenCalled();
	} finally {
		await fixture.disposeFn();
	}
});

it("selects the private HEAD signature after CDN conversion while retaining GET and metadata POST", async () => {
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
		const forwarded = await fixture.app.fetch(
			new Request(url, {
				headers: {
					Cookie: sessionCookie,
					"X-Serakki-Method": "HEAD",
				},
			}),
		);
		const get = await fixture.app.fetch(
			new Request(url, {
				headers: {
					Cookie: sessionCookie,
					"X-Serakki-Method": "POST",
				},
			}),
		);
		for (const response of [
			native,
			forwarded,
			get,
		])
			expect(response.status).toBe(307);
		expect(forwarded.headers.get("location")).toBe(native.headers.get("location"));
		expect(get.headers.get("location")).not.toBe(native.headers.get("location"));
		expect(new URL(forwarded.headers.get("location") ?? "").pathname).toBe(
			"/users/alice/game/saves/one.serasave",
		);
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

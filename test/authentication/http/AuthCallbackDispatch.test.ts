import { expect, it, vi } from "vitest";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neondatabase/auth/server";

it.each([
	"/api/auth/callback",
	"/api/registration/callback",
])("rejects HEAD before a one-time Auth exchange in native Start dispatch at %s", async (path) => {
	vi.resetModules();
	const origin = "https://dev.serakki.test";
	const authBaseUrl = "https://managed.neon.test/app/auth";
	const sessionCookie = `${NEON_AUTH_SESSION_COOKIE_NAME}=exchanged-session`;
	for (const [key, value] of Object.entries({
		DATABASE_URL: "",
		SERAKKI_APP_ORIGIN: origin,
		NEON_AUTH_BASE_URL: authBaseUrl,
		SERAKKI_AUTH_SECRET: "auth-dispatch-test-secret-at-least-32-characters",
		SERAKKI_CATALOG_STORAGE: "[]",
		TSS_DEV_SERVER: "true",
	}))
		vi.stubEnv(key, value);
	const consumed = new Set<string>();
	let exchangeAttempts = 0;
	const upstreamFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : input.toString());
		if (url.origin !== new URL(authBaseUrl).origin || !url.pathname.endsWith("get-session"))
			throw new Error("Unexpected managed Auth request.");
		const verifier = url.searchParams.get("neon_auth_session_verifier");
		const cookie = new Headers(init?.headers).get("cookie");
		if (verifier !== null) exchangeAttempts += 1;
		if (verifier === null ? cookie !== sessionCookie : consumed.has(verifier))
			return new Response(null, {
				status: 401,
			});
		if (verifier !== null) consumed.add(verifier);
		return Response.json(
			{
				user: {
					id: "account",
					email: "player@example.test",
					emailVerified: true,
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
				},
				session: {
					id: "session",
					token: "synthetic-session-token",
					userId: "account",
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
					expiresAt: "2099-01-01T00:00:00.000Z",
				},
			},
			{
				headers:
					verifier === null
						? {}
						: {
								"Set-Cookie": `${sessionCookie}; Path=/; HttpOnly; Secure`,
							},
			},
		);
	});
	vi.stubGlobal("fetch", upstreamFn);
	const [{ createStartHandler }, { cloudRuntime }] = await Promise.all([
		import("@tanstack/react-start/server"),
		import("~/application-backend/layer/CloudLayer"),
	]);
	const fetchFn = createStartHandler(() => {
		throw new Error("An Auth protocol request must not render the application.");
	});
	try {
		const url = new URL(path, origin);
		url.searchParams.set("neon_auth_session_verifier", "one-time-verifier");
		const head = await fetchFn(
			new Request(url, {
				method: "HEAD",
			}),
		);
		expect.soft(head.status).toBe(405);
		expect.soft(head.headers.get("allow")).toBe("GET");
		expect.soft(upstreamFn).not.toHaveBeenCalled();
		const get = await fetchFn(new Request(url));
		expect.soft(exchangeAttempts).toBe(1);
		expect(get.status).toBe(302);
		expect(get.headers.get("location")).toBe(new URL(path, origin).href);
		expect(get.headers.getSetCookie()[0]).toContain(sessionCookie);
	} finally {
		await cloudRuntime.dispose();
	}
});

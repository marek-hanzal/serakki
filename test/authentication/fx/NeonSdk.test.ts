import { Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";

const apiOrigin = "https://api.serakki.test";
const createAuthFx = createHostedAuthFx({
	authBaseUrl: "https://managed.neon.test/auth",
	cookieSecret: "neon-sdk-test-secret-at-least-32-characters",
	apiOrigin,
});

it("rejects a managed callback error before exchanging a verifier or accepting another browser session", async () => {
	const upstreamFn = vi.fn<typeof fetch>();
	vi.stubGlobal("fetch", upstreamFn);
	const auth = await Effect.runPromise(createAuthFx);
	const errorUrl = `${apiOrigin}/register/link-expired`;
	const response = await Effect.runPromise(
		auth.callbackFx({
			request: new Request(
				`${apiOrigin}/api/registration/callback?error=INVALID_TOKEN&neon_auth_session_verifier=ignored`,
				{
					headers: {
						Cookie: "__Secure-neon-auth.session_token=another-session",
					},
				},
			),
			path: "/api/registration/callback",
			successUrl: `${apiOrigin}/register/finish`,
			errorUrl,
		}),
	);
	expect(response.status).toBe(302);
	expect(response.headers.get("location")).toBe(errorUrl);
	expect(response.headers.getSetCookie()).toEqual([]);
	expect(upstreamFn).not.toHaveBeenCalled();
});

it("forwards callback cancellation through the native SDK clones to the actual fetch", async () => {
	const incoming = new AbortController();
	let upstreamSignal: AbortSignal | null | undefined;
	const started = Effect.runSync(Deferred.make<void>());
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>((_input, init) => {
			upstreamSignal = init?.signal;
			Effect.runSync(Deferred.succeed(started, undefined));
			return new Promise((_resolve, reject) =>
				upstreamSignal?.addEventListener("abort", () => reject(upstreamSignal?.reason), {
					once: true,
				}),
			);
		}),
	);
	const auth = await Effect.runPromise(createAuthFx);
	const result = Effect.runPromise(
		auth.callbackFx({
			request: new Request(
				`${apiOrigin}/api/auth/callback?neon_auth_session_verifier=verifier`,
				{
					signal: incoming.signal,
				},
			),
			path: "/api/auth/callback",
			successUrl: "https://my.serakki.test/",
			errorUrl: "https://my.serakki.test/login/link-expired",
		}),
	);
	await Effect.runPromise(Deferred.await(started));
	incoming.abort();
	expect((await result).headers.get("location")).toBe(
		"https://my.serakki.test/login/link-expired",
	);
	expect(upstreamSignal?.aborted).toBe(true);
});

it("physically aborts an upstream fetch at the SDK deadline", async () => {
	vi.useFakeTimers();
	try {
		vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
			const controller = new AbortController();
			setTimeout(
				() => controller.abort(new DOMException("Timed out", "TimeoutError")),
				milliseconds,
			);
			return controller.signal;
		});
		const started = Effect.runSync(Deferred.make<void>());
		let upstreamSignal: AbortSignal | null | undefined;
		vi.stubGlobal(
			"fetch",
			vi.fn<typeof fetch>((_input, init) => {
				upstreamSignal = init?.signal;
				Effect.runSync(Deferred.succeed(started, undefined));
				return new Promise((_resolve, reject) =>
					upstreamSignal?.addEventListener(
						"abort",
						() => reject(upstreamSignal?.reason),
						{
							once: true,
						},
					),
				);
			}),
		);
		const auth = await Effect.runPromise(createAuthFx);
		const response = Effect.runPromise(
			auth.proxyFx("sign-in/magic-link", new Request(`${apiOrigin}/api/auth/login`)),
		);
		await Effect.runPromise(Deferred.await(started));
		await vi.advanceTimersByTimeAsync(10_000);
		expect((await response).ok).toBe(false);
		expect(upstreamSignal?.aborted).toBe(true);
	} finally {
		vi.useRealTimers();
	}
});

it("settles successful and rejected wire bodies even when the HTTP owner only uses status and cookies", async () => {
	for (const status of [
		200,
		429,
	]) {
		const upstream = Response.json(
			{
				status: true,
			},
			{
				status,
			},
		);
		vi.stubGlobal(
			"fetch",
			vi.fn<typeof fetch>(async () => upstream),
		);
		const auth = await Effect.runPromise(createAuthFx);
		const response = await Effect.runPromise(
			auth.proxyFx("sign-in/magic-link", new Request(`${apiOrigin}/api/auth/login`)),
		);
		expect(response.status).toBe(status);
		expect(upstream.bodyUsed).toBe(true);
		expect(upstream.body?.locked).toBe(false);
	}
});

it("cancels oversized and interrupted response bodies without retaining a wire reader", async () => {
	for (const oversized of [
		true,
		false,
	]) {
		const cancelFn = vi.fn();
		const started = Effect.runSync(Deferred.make<void>());
		const upstream = new Response(
			new ReadableStream<Uint8Array>({
				start(controller) {
					if (oversized) controller.enqueue(new Uint8Array(65_537));
				},
				cancel: cancelFn,
			}),
		);
		vi.stubGlobal(
			"fetch",
			vi.fn<typeof fetch>(async () => {
				Effect.runSync(Deferred.succeed(started, undefined));
				return upstream;
			}),
		);
		const controller = new AbortController();
		const auth = await Effect.runPromise(createAuthFx);
		const pending = Effect.runPromise(
			auth.proxyFx(
				"get-session",
				new Request(`${apiOrigin}/api/auth/session?disableCookieCache=true`, {
					signal: controller.signal,
				}),
			),
		);
		await Effect.runPromise(Deferred.await(started));
		if (!oversized) controller.abort();
		expect((await pending).ok).toBe(false);
		expect(cancelFn).toHaveBeenCalledTimes(1);
		expect(upstream.body?.locked).toBe(false);
	}
});

it("isolates invalid and empty verifier exchanges from encoded browser cookies while preserving ordinary session reads", async () => {
	const sessionCookie = "__Secure-neon-auth.session_token=probe-old-session";
	const encodedCookie =
		"__Secure-neon-auth.session_challenge=challenge%3B%20__Secure-neon-auth.session_token%3Dprobe-old-session";
	const upstreamFn = vi.fn<typeof fetch>(async (_input, init) =>
		Response.json(
			new Headers(init?.headers).get("cookie")?.includes("probe-old-session")
				? {
						user: {
							id: "old-account",
							email: "old@example.test",
							emailVerified: true,
						},
						session: {
							userId: "old-account",
							expiresAt: "2099-01-01T00:00:00.000Z",
						},
					}
				: null,
		),
	);
	vi.stubGlobal("fetch", upstreamFn);
	const auth = await Effect.runPromise(createAuthFx);
	for (const verifier of [
		"invalid-verifier",
		"",
	]) {
		upstreamFn.mockClear();
		const callback = new URL("/api/auth/callback", apiOrigin);
		callback.searchParams.set("neon_auth_session_verifier", verifier);
		const response = await Effect.runPromise(
			auth.callbackFx({
				request: new Request(callback, {
					headers: {
						Cookie: `${sessionCookie}; ${encodedCookie}`,
					},
				}),
				path: "/api/auth/callback",
				successUrl: `${apiOrigin}/my/dashboard`,
				errorUrl: `${apiOrigin}/login/link-expired`,
			}),
		);
		expect(upstreamFn).toHaveBeenCalledOnce();
		const [input, init] = upstreamFn.mock.calls[0]!;
		expect(new Headers(init?.headers).get("cookie")).toBe("");
		expect(new URL(String(input)).searchParams.get("neon_auth_session_verifier")).toBe(
			verifier,
		);
		expect(response.headers.get("location")).toBe(`${apiOrigin}/login/link-expired`);
		expect(response.headers.getSetCookie()).toEqual([]);
	}
	upstreamFn.mockClear();
	const session = await Effect.runPromise(
		auth.readSessionFx(
			new Request(`${apiOrigin}/api/auth/session`, {
				headers: {
					Cookie: sessionCookie,
				},
			}),
		),
	);
	expect(session.user.id).toBe("old-account");
	expect(upstreamFn).toHaveBeenCalledOnce();
	expect(new Headers(upstreamFn.mock.calls[0]?.[1]?.headers).get("cookie")).toBe(sessionCookie);
});

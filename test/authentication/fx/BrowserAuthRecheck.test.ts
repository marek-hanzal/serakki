// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";

vi.mock("~/authentication/serverfn/authSessionFn", () => ({
	authSessionFn: async ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) => {
		const response = await fetchFn("/_serverFn/auth-session", {
			signal,
		});
		return response.ok ? response.json() : response;
	},
}));
vi.mock("~/authentication/serverfn/authLogoutFn", () => ({
	authLogoutFn: ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) =>
		fetchFn("/_serverFn/auth-logout", {
			method: "POST",
			signal,
		}),
}));

const user = {
	id: "verified-user",
	email: "player@example.test",
};
const other = {
	id: "other-user",
	email: "other@example.test",
};

it("shares overlapping checks and releases successful and failed results before the next event", async () => {
	const scope = Scope.makeUnsafe();
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	let settleFn: ((response: Response) => void) | undefined;
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation(
			() =>
				new Promise((resolveFn) => {
					settleFn = resolveFn;
				}),
		);
	try {
		await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				reloadFn,
				requestLoginFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		for (const status of [
			200,
			503,
			200,
		]) {
			const count = fetchFn.mock.calls.length;
			window.dispatchEvent(new Event("focus"));
			window.dispatchEvent(
				new PageTransitionEvent("pageshow", {
					persisted: true,
				}),
			);
			window.dispatchEvent(new Event("focus"));
			await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(count + 1));
			if (!settleFn) throw new Error("Session recheck did not start.");
			settleFn(
				status === 200
					? Response.json(user)
					: new Response(null, {
							status,
						}),
			);
			// Drain the completed transport and its Effect/Promise settlement before the next event.
			await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
			expect(fetchFn.mock.calls[count]?.[1]?.signal?.aborted).toBe(true);
		}
		expect(fetchFn).toHaveBeenCalledTimes(4);
		expect(reloadFn).not.toHaveBeenCalled();
		expect(requestLoginFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it.each([
	"revoked",
	"changed",
] as const)("settles a shared %s session check with one identity action", async (mode) => {
	const scope = Scope.makeUnsafe();
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	let settleFn: ((response: Response) => void) | undefined;
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation(
			() =>
				new Promise((resolveFn) => {
					settleFn = resolveFn;
				}),
		);
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				reloadFn,
				requestLoginFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
		if (!settleFn) throw new Error("Session recheck did not start.");
		settleFn(
			mode === "changed"
				? Response.json(other)
				: new Response(null, {
						status: 401,
					}),
		);
		await vi.waitFor(() => {
			expect(auth.isRevokedFn()).toBe(true);
			expect(reloadFn).toHaveBeenCalledTimes(mode === "changed" ? 1 : 0);
			expect(requestLoginFn).toHaveBeenCalledTimes(mode === "revoked" ? 1 : 0);
		});
		window.dispatchEvent(new Event("focus"));
		await expect(auth.fetchFn("/_serverFn/game-list")).rejects.toThrow();
		expect(fetchFn).toHaveBeenCalledTimes(2);
		expect(auth.user).toEqual(user);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it.each([
	"document close",
	"sign-out",
] as const)("retires a shared check on %s and ignores a late account response", async (mode) => {
	const scope = Scope.makeUnsafe();
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	let settleFn: ((response: Response) => void) | undefined;
	let signal: AbortSignal | null | undefined;
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation((input, init) => {
			if (input === "/_serverFn/auth-logout")
				return Promise.resolve(
					new Response(null, {
						status: 200,
					}),
				);
			signal = init?.signal;
			return new Promise((resolveFn) => {
				settleFn = resolveFn;
			});
		});
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				reloadFn,
				requestLoginFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
		if (mode === "sign-out") await Effect.runPromise(auth.signOutFx);
		else await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(signal?.aborted).toBe(true);
		expect(auth.isRevokedFn()).toBe(true);
		if (!settleFn) throw new Error("Session recheck did not start.");
		settleFn(Response.json(other));
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		window.dispatchEvent(new Event("focus"));
		expect(fetchFn).toHaveBeenCalledTimes(mode === "sign-out" ? 3 : 2);
		expect(reloadFn).not.toHaveBeenCalled();
		if (mode === "sign-out")
			expect(requestLoginFn).toHaveBeenCalledExactlyOnceWith({
				returnToCurrent: false,
			});
		else expect(requestLoginFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

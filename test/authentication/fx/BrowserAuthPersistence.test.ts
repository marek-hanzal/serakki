// @vitest-environment jsdom
import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";

vi.mock("~/authentication/serverfn/authSessionFn", () => ({
	authSessionFn: async ({ fetch: fetchFn }: { readonly fetch: typeof fetch }) =>
		(await fetchFn("/session")).json(),
}));
vi.mock("~/authentication/serverfn/authLogoutFn", () => ({
	authLogoutFn: ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) =>
		fetchFn("/logout", {
			method: "POST",
			signal,
		}),
}));
const user = {
	id: "admitted-user",
	email: "player@example.test",
};

it("settles pending project persistence while authentication is live before posting sign-out", async () => {
	const scope = Scope.makeUnsafe();
	const started = Deferred.makeUnsafe<void>();
	const ready = Deferred.makeUnsafe<void>();
	const events: string[] = [];
	const fetchFn = vi.fn<typeof fetch>(async (input) => {
		if (input === "/session") return Response.json(user);
		events.push("logout");
		return new Response(null, {
			status: 200,
		});
	});
	const requestLoginFn = vi.fn(() => events.push("redirect"));
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				requestLoginFn,
				reloadFn: vi.fn(),
				beforeSignOutFx: Effect.gen(function* () {
					events.push("persist");
					yield* Deferred.succeed(started, undefined);
					yield* Deferred.await(ready);
					events.push("persisted");
				}),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const pending = Effect.runPromise(auth.signOutFx);
		await Effect.runPromise(Deferred.await(started));
		expect(events).toEqual([
			"persist",
		]);
		expect(auth.isRevokedFn()).toBe(false);
		expect(fetchFn).toHaveBeenCalledTimes(1);
		Effect.runSync(Deferred.succeed(ready, undefined));
		await pending;
		expect(events).toEqual([
			"persist",
			"persisted",
			"logout",
			"redirect",
		]);
		expect(auth.isRevokedFn()).toBe(true);
	} finally {
		Effect.runSync(Deferred.succeed(ready, undefined));
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("keeps authentication available after persistence failure and allows sign-out retry", async () => {
	const scope = Scope.makeUnsafe();
	let failed = true;
	const requestLoginFn = vi.fn();
	const fetchFn = vi.fn<typeof fetch>(async (input) =>
		input === "/session"
			? Response.json(user)
			: new Response(null, {
					status: 200,
				}),
	);
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				requestLoginFn,
				reloadFn: vi.fn(),
				beforeSignOutFx: Effect.suspend(() =>
					failed ? Effect.fail(new Error("Storage unavailable")) : Effect.void,
				),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(await Effect.runPromise(auth.signOutFx.pipe(Effect.result))).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(auth.isRevokedFn()).toBe(false);
		expect(fetchFn).toHaveBeenCalledTimes(1);
		expect(requestLoginFn).not.toHaveBeenCalled();
		failed = false;
		await Effect.runPromise(auth.signOutFx);
		expect(fetchFn).toHaveBeenCalledTimes(2);
		expect(fetchFn).toHaveBeenLastCalledWith(
			"/logout",
			expect.objectContaining({
				method: "POST",
			}),
		);
		expect(requestLoginFn).toHaveBeenCalledExactlyOnceWith({
			returnToCurrent: false,
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

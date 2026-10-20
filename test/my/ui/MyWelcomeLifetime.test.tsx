// @vitest-environment jsdom
import { act } from "react";
import { Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { auth, rpc, revokedFn, createRouterFn, disposeRouterFn } from "./MyWelcome.test/fixture";

it.each([
	"success",
	401,
	503,
] as const)(
	"a retired account's %s completion leaves the document handoff with Auth until route departure",
	async (outcome) => {
		const completion = Promise.withResolvers<unknown>();
		rpc.completeFn.mockReturnValueOnce(completion.promise);
		const router = createRouterFn();
		router.history.replace("/my/welcome?return=%2Fmy%2Fmini%2Fclaim");
		const documentNavigationFn = vi.fn();
		const navigateFn = router.navigate;
		vi.spyOn(router, "navigate").mockImplementation((options) => {
			if (options.reloadDocument) {
				documentNavigationFn(options);
				return Promise.resolve();
			}
			return navigateFn(options);
		});
		let settled = false;
		const pending = router.load().then(() => {
			settled = true;
		});
		try {
			await vi.waitFor(() => expect(rpc.completeFn).toHaveBeenCalledOnce());
			revokedFn.mockReturnValue(true);
			await act(async () => {
				completion.resolve(
					outcome === "success"
						? auth.user
						: new Response(null, {
								status: outcome,
							}),
				);
				// Drain the native transport, Effect and Router promise callbacks through one event turn.
				await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
			});
			expect(documentNavigationFn).not.toHaveBeenCalled();
			expect(settled).toBe(false);
			await router.navigate({
				to: "/login",
			});
			await pending;
			expect(router.state.location.pathname).toBe("/login");
			expect(documentNavigationFn).not.toHaveBeenCalled();
		} finally {
			completion.resolve(auth.user);
			await router.navigate({
				to: "/login",
			});
			await pending;
			await disposeRouterFn(router);
		}
	},
);

it("an overlapped Welcome return ignores the old completion's failure after its successor succeeds", async () => {
	const old = Promise.withResolvers<unknown>();
	rpc.completeFn.mockReturnValueOnce(old.promise).mockResolvedValueOnce(auth.user);
	const router = createRouterFn();
	try {
		const pending = router.load();
		await vi.waitFor(() => expect(rpc.completeFn).toHaveBeenCalledOnce());
		const signal = rpc.completeFn.mock.calls[0]?.[0]?.signal;
		await router.navigate({
			to: "/my/welcome",
			search: {
				return: "/my/profile",
			},
		});
		await pending;
		expect(signal?.aborted).toBe(true);
		await act(async () => {
			old.resolve(
				new Response(null, {
					status: 503,
				}),
			);
			await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		});
		expect(router.state.location.pathname).toBe("/my/welcome");
		expect(router.state.location.search).toMatchObject({
			return: "/my/profile",
		});
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(rpc.completeFn).toHaveBeenCalledTimes(2);
	} finally {
		old.resolve(auth.user);
		await disposeRouterFn(router);
	}
});

it.each([
	"defect",
	"interruption",
] as const)(
	"retains the exact completion and cleanup %s Cause ahead of account retirement",
	async (cleanup) => {
		const completion = Promise.withResolvers<unknown>();
		rpc.completeFn.mockReturnValueOnce(completion.promise);
		const defect = new Error("completion cleanup failed");
		let observed: unknown;
		const runtime: typeof RendererRuntime = {
			...RendererRuntime,
			runPromiseExit: async (program, options) => {
				const exit = await RendererRuntime.runPromiseExit(
					program.pipe(
						Effect.ensuring(
							cleanup === "defect" ? Effect.die(defect) : Effect.interrupt,
						),
					),
					options,
				);
				if (Exit.isFailure(exit)) observed = exit.cause;
				return exit;
			},
		};
		const router = createRouterFn({
			runtime,
		});
		try {
			const pending = router.load();
			await vi.waitFor(() => expect(rpc.completeFn).toHaveBeenCalledOnce());
			revokedFn.mockReturnValue(true);
			completion.resolve(
				new Response(null, {
					status: 503,
				}),
			);
			await pending;
			expect(observed).toBeDefined();
			expect(router.state.matches.at(-1)?.error).toBe(observed);
		} finally {
			completion.resolve(auth.user);
			await disposeRouterFn(router);
		}
	},
);

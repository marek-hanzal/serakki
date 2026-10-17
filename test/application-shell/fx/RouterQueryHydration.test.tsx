// @vitest-environment jsdom
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { attachRouterServerSsrUtils } from "@tanstack/react-router/ssr/server";
import { Effect, Exit, Scope } from "effect";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getRouter } from "~/router";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const createRequestRouterFn = () => {
	vi.stubGlobal("window", undefined);
	vi.stubGlobal("document", undefined);
	try {
		const router = getRouter();
		router.update({
			context: router.options.context,
			history: createMemoryHistory(),
		});
		return router;
	} finally {
		vi.unstubAllGlobals();
	}
};

describe("document Query ownership", () => {
	it("isolates concurrent request caches even when their private query keys match", async () => {
		const first = createRequestRouterFn();
		const second = createRequestRouterFn();
		try {
			expect(first.options.context.queryClient).not.toBe(second.options.context.queryClient);
			await Promise.all([
				first.options.context.queryClient.fetchQuery({
					queryKey: [
						"private-reader",
					],
					queryFn: async () => "first-reader",
				}),
				second.options.context.queryClient.fetchQuery({
					queryKey: [
						"private-reader",
					],
					queryFn: async () => "second-reader",
				}),
			]);
			expect(
				first.options.context.queryClient.getQueryData([
					"private-reader",
				]),
			).toBe("first-reader");
			expect(
				second.options.context.queryClient.getQueryData([
					"private-reader",
				]),
			).toBe("second-reader");
		} finally {
			await Effect.runPromise(Scope.close(first.options.context.documentScope, Exit.void));
			await Effect.runPromise(Scope.close(second.options.context.documentScope, Exit.void));
			first.history.destroy();
			second.history.destroy();
		}
	});

	it("hydrates the router's own Query provider without another read of fresh SSR data", async () => {
		const server = createRequestRouterFn();
		const browser = getRouter();
		const readFn = vi.fn(async () => "admitted-reader");
		const options = queryOptions({
			queryKey: [
				"hydrated-reader",
			],
			queryFn: readFn,
			staleTime: 60_000,
		});
		function Reader() {
			return <p>{useSuspenseQuery(options).data}</p>;
		}
		const ServerWrap = server.options.Wrap;
		const BrowserWrap = browser.options.Wrap;
		if (ServerWrap === undefined || BrowserWrap === undefined)
			throw new Error("The router must install its Query provider.");
		attachRouterServerSsrUtils({
			router: server,
			manifest: undefined,
		});
		const element = document.createElement("div");
		document.body.append(element);
		let root: ReturnType<typeof hydrateRoot> | undefined;
		try {
			await server.options.context.queryClient.fetchQuery(options);
			await server.options.context.queryClient.fetchQuery({
				queryKey: [
					"private-account",
				],
				queryFn: async () => "account-secret",
				meta: {
					ssr: false,
				},
			});
			element.innerHTML = renderToString(
				<ServerWrap>
					<Reader />
				</ServerWrap>,
			);
			const dehydrated = await server.options.dehydrate?.();
			if (dehydrated === undefined)
				throw new Error("SSR must dehydrate the request's Query cache.");
			server.serverSsr?.setRenderFinished();
			await browser.options.hydrate?.(dehydrated);
			await act(async () => {
				root = hydrateRoot(
					element,
					<BrowserWrap>
						<Reader />
					</BrowserWrap>,
				);
			});
			expect(element.textContent).toBe("admitted-reader");
			expect(readFn).toHaveBeenCalledTimes(1);
			expect(browser.options.context.queryClient.getQueryData(options.queryKey)).toBe(
				"admitted-reader",
			);
			expect(
				browser.options.context.queryClient.getQueryData([
					"private-account",
				]),
			).toBeUndefined();
		} finally {
			await act(async () => root?.unmount());
			element.remove();
			server.serverSsr?.cleanup();
			await Effect.runPromise(Scope.close(server.options.context.documentScope, Exit.void));
			await Effect.runPromise(Scope.close(browser.options.context.documentScope, Exit.void));
			server.history.destroy();
			browser.history.destroy();
		}
	});

	it("cancels an admitted read and removes private data when its document retires", async () => {
		const router = getRouter();
		const queryClient = router.options.context.queryClient;
		queryClient.setQueryData(
			[
				"settled-private-reader",
			],
			"private-data",
		);
		let requestSignal: AbortSignal | undefined;
		const pending = queryClient
			.fetchQuery({
				queryKey: [
					"pending-private-reader",
				],
				queryFn: ({ signal }) => {
					requestSignal = signal;
					return new Promise<string>(() => undefined);
				},
			})
			.catch(() => undefined);
		try {
			expect(requestSignal?.aborted).toBe(false);
			await Effect.runPromise(router.options.context.documentRetirementFx);
			await pending;
			expect(requestSignal?.aborted).toBe(true);
			expect(queryClient.getQueryCache().getAll()).toEqual([]);
		} finally {
			router.history.destroy();
		}
	});
});

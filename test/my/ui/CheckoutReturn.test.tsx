// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { createMemoryHistory } from "@tanstack/react-router";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";

const rpc = vi.hoisted(() => ({
	entitlementsFn: vi.fn<() => Promise<EntitlementSchema.Type[]>>(),
	syncFn: vi.fn<() => Promise<EntitlementSchema.Type[]>>(),
}));
vi.mock("~/entitlement/serverfn/syncEntitlementsFn", () => ({
	syncEntitlementsFn: rpc.syncFn,
}));

vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpc.entitlementsFn,
}));
vi.mock("~/purchase-contract/serverfn/readPendingPurchaseContractsFn", () => ({
	readPendingPurchaseContractsFn: async () => [],
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));

it.each([
	"/my/serakki/home",
	"/my/mini/home",
])(
	"accepts the reconciled Checkout snapshot before fresh cloud admission and preserves cancellation through %s",
	async (path) => {
		const scope = Scope.makeUnsafe();
		const registry = AtomRegistry.make();
		const catalog = Effect.runSync(
			createMyCatalogFx({
				catalogUrls: [],
				fetchFn: fetch,
				publicFetchFn: async () => Response.json([]),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const context = Context.make(MyCatalog, catalog).pipe(
			Context.add(AtomRegistry.AtomRegistry, registry),
		);
		// Match the renderer host's dynamic Context boundary while retaining the exact service objects.
		const runtime = ManagedRuntime.make(
			Layer.succeedContext(Context.makeUnsafe<unknown>(context.mapUnsafe)),
		);
		const atom = MyCatalogAtom(catalog);
		const unmountFn = registry.mount(atom);
		try {
			rpc.entitlementsFn.mockReset().mockResolvedValue([]);
			await Effect.runPromise(catalog.readFx);
			await new Promise((resolveFn) => setTimeout(resolveFn, 0));
			const cached = registry.get(atom);
			expect(cached._tag).toBe("Success");
			for (const checkout of [
				"complete",
				"cancelled",
			] as const) {
				const router = Effect.runSync(
					createSerakkiRouterFx({
						pendingComponent: LoadingScreen,
						rendererRuntime: runtime,
						documentScope: scope,
					}),
				);
				router.update({
					context: {
						...router.options.context,
						cloudActivationFx: Effect.succeed({
							cloudAuth: {
								user: {
									id: "account-a",
									email: "a@example.test",
								},
								fetchFn: fetch,
								isRevokedFn: () => false,
								signOutFx: Effect.void,
							},
							rendererRuntime: runtime,
							cloudPreferencesFx: Effect.void,
						}),
					},
					history: createMemoryHistory({
						initialEntries: [
							`${path}?checkout=${checkout}`,
						],
					}),
				});
				rpc.entitlementsFn.mockResolvedValue([
					{
						product: "runtime-product",
						code: "serakki",
						feature: "serakki",
					},
					{
						product: "runtime-product",
						code: "serakki",
						feature: "mini",
					},
				]);
				rpc.syncFn.mockReset();
				const expected: EntitlementSchema.Type[] = [
					{
						product: "runtime-product",
						code: "serakki",
						feature: "serakki",
					},
					{
						product: "runtime-product",
						code: "serakki",
						feature: "mini",
					},
				];
				let releaseFn = () => {};
				let startedFn = () => {};
				const started = new Promise<void>((resolveFn) => {
					startedFn = resolveFn;
				});
				const pending = new Promise<void>((resolveFn) => {
					releaseFn = resolveFn;
				});
				rpc.syncFn.mockImplementation(async () => {
					startedFn();
					await pending;
					rpc.entitlementsFn.mockResolvedValue(expected);
					return expected;
				});
				const calls = rpc.entitlementsFn.mock.calls.length;
				const loading = router.load();
				if (path === "/my/serakki/home" && checkout === "complete") {
					await loading;
					expect(router.state.location.pathname).toBe("/my/serakki/claim/welcome");
					expect(router.state.location.search).toEqual({});
					expect(rpc.syncFn).not.toHaveBeenCalled();
					expect(await Effect.runPromise(catalog.readEntitlementsFx)).toEqual(expected);
					await Effect.runPromise(catalog.readFx);
					await new Promise((resolveFn) => setTimeout(resolveFn, 0));
					expect(registry.get(atom)).toMatchObject({
						_tag: "Success",
						value: {
							entitlements: {
								_tag: "Success",
								success: expected,
							},
						},
					});
					continue;
				}
				if (checkout === "complete") {
					await started;
					expect(rpc.entitlementsFn.mock.calls).toHaveLength(calls);
					releaseFn();
				}
				await loading;
				expect(router.state.location.pathname).toBe(path);
				expect(router.state.matches.at(-1)?.search).toMatchObject({
					checkout,
				});
				expect(rpc.syncFn).toHaveBeenCalledTimes(checkout === "complete" ? 1 : 0);
				await Effect.runPromise(catalog.readFx);
				await new Promise((resolveFn) => setTimeout(resolveFn, 0));
				expect(router.state.matches.at(-1)?.status).toBe("success");
				expect(rpc.entitlementsFn.mock.calls.length).toBe(
					calls + (checkout === "complete" ? 1 : 2),
				);
				const current = registry.get(atom);
				expect(current).not.toBe(cached);
				if (current._tag !== "Success") throw new Error("Catalogue did not settle.");
				expect(current.value.entitlements).toMatchObject({
					_tag: "Success",
					success: expected,
				});
			}
		} finally {
			unmountFn();
			registry.dispose();
			await runtime.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	},
);

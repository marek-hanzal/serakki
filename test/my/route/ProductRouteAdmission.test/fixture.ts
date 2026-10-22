import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { createMemoryHistory } from "@tanstack/react-router";
import { Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { MyCatalog } from "~/my/service/MyCatalog";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

export const entries = [
	{
		path: "/my/mini/claim/welcome",
		feature: "mini",
		claim: "/my/mini/claim",
	},
	{
		path: "/my/mini/home",
		feature: "mini",
		claim: "/my/mini/claim",
	},
	{
		path: "/my/serakki/claim/welcome",
		feature: "serakki",
		claim: "/my/serakki/claim",
	},
	{
		path: "/my/serakki/home",
		feature: "serakki",
		claim: "/my/serakki/claim",
	},
] as const;
export const grants: readonly EntitlementSchema.Type[] = [
	{
		product: "mini-product",
		code: "serakki-mini",
		feature: "mini",
	},
];
export const readFn = vi.fn<() => MyCatalog["readEntitlementsFx"]>();
export const refreshFn = vi.fn<() => MyCatalog["refreshFx"]>();
const disposals: (() => Promise<void>)[] = [];
beforeEach(() => {
	readFn.mockReset().mockReturnValue(Effect.succeed(grants));
	refreshFn
		.mockReset()
		.mockReturnValue(Effect.die("Ordinary admission must not reconcile purchases."));
});
afterEach(async () => {
	for (const disposeFn of disposals.splice(0)) await disposeFn();
});

/** Execute the actual file-route guards; Auth is already admitted and no page needs mounting. */
export const createRouterFn = async () => {
	const scope = Scope.makeUnsafe();
	const catalog: MyCatalog = {
		readEntitlementsFx: Effect.suspend(readFn),
		readFx: Effect.die("Product admission must not read public catalogs."),
		refreshFx: Effect.suspend(refreshFn),
		invalidateFx: Effect.void,
		createCheckoutFx: () => Effect.die("Product admission must not start Checkout."),
	};
	const runtime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.succeed(MyCatalog, catalog),
			AtomRegistry.layer,
			Layer.succeed(BackendConnection, {
				baseUrl: "https://api.example.test",
				clientId: "fixture-client",
				fetchFn: vi.fn<typeof fetch>(async () => {
					throw new Error("Unexpected protected request.");
				}),
				readyFx: Effect.void,
				subscribeSessionReplacedFn: () => () => {},
			}),
		),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: runtime,
			documentScope: scope,
		}),
	);
	router.routesById["/my"].options.beforeLoad = undefined;
	// Profile is only the inert departure target in these product guard tests.
	router.routesById["/my/profile"].options.loader = undefined;
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/profile",
			],
		}),
	});
	disposals.push(async () => {
		router.history.destroy();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await runtime.dispose();
	});
	await router.load();
	return router;
};

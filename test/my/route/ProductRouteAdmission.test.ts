// @vitest-environment jsdom
import { createMemoryHistory } from "@tanstack/react-router";
import { Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { MyCatalog } from "~/my/service/MyCatalog";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
	readWebsiteImageSourceFn: () => "",
	readWebsiteResourceUrlFn: () => "",
}));

const entries = [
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
const grants: readonly EntitlementSchema.Type[] = [
	{
		product: "mini-product",
		code: "serakki-mini",
		feature: "mini",
	},
];
const readFn = vi.fn<() => MyCatalog["readEntitlementsFx"]>();
const disposals: (() => Promise<void>)[] = [];
beforeEach(() => readFn.mockReset().mockReturnValue(Effect.succeed(grants)));
afterEach(async () => {
	for (const disposeFn of disposals.splice(0)) await disposeFn();
});

/** Execute the actual file-route guards; Auth is already admitted and no page needs mounting. */
const createRouterFn = async () => {
	const scope = Scope.makeUnsafe();
	const catalog: MyCatalog = {
		readEntitlementsFx: Effect.suspend(readFn),
		readFx: Effect.die("Product admission must not read public catalogs."),
		refreshFx: Effect.die("Ordinary product admission must not reconcile purchases."),
		invalidateFx: Effect.void,
		createCheckoutFx: () => Effect.die("Product admission must not start Checkout."),
	};
	const runtime = ManagedRuntime.make(Layer.succeed(MyCatalog, catalog));
	const router = Effect.runSync(
		createSerakkiRouterFx({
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

it.each(entries)(
	"admits $path from the exact document's $feature grant on repeat visits",
	async ({ path, feature }) => {
		readFn.mockReturnValue(
			Effect.succeed([
				{
					product: "exact-product",
					code: "bundle",
					feature,
				},
			]),
		);
		const router = await createRouterFn();
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(readFn).toHaveBeenCalledOnce();
		await router.navigate({
			to: "/my/profile",
		});
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("success");
	},
);

it.each(entries)(
	"replaces a denied $path entry with Claim without adding a history entry",
	async ({ path, claim }) => {
		readFn.mockReturnValue(
			Effect.succeed([
				{
					...grants[0],
					feature: "desktop-mini",
				},
			]),
		);
		const router = await createRouterFn();
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(claim);
		await router.history.back();
		await router.load();
		expect(router.state.location.pathname).toBe("/my/profile");
	},
);

it.each(entries)(
	"keeps failed reads at $path as errors rather than missing-access redirects",
	async ({ path }) => {
		const router = await createRouterFn();
		readFn.mockReturnValueOnce(
			Effect.fail(
				new EntitlementError({
					reason: "unavailable",
				}),
			),
		);
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("error");
	},
);

it.each(entries)(
	"keeps a defect at $path observable rather than interpreting it as an absent grant",
	async ({ path }) => {
		const defect = new Error("Catalog owner failed.");
		const router = await createRouterFn();
		readFn.mockReturnValueOnce(Effect.die(defect));
		await router.navigate({
			to: path,
		});
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.matches.at(-1)?.status).toBe("error");
		expect(String(router.state.matches.at(-1)?.error)).toContain(defect.message);
	},
);

it.each(entries)(
	"cancels $path's exact waiter and ignores a late denial after superseding navigation",
	async ({ path }) => {
		const response = Promise.withResolvers<readonly EntitlementSchema.Type[]>();
		let signal: AbortSignal | undefined;
		readFn.mockReturnValueOnce(
			Effect.promise((current) => {
				signal = current;
				return response.promise;
			}),
		);
		const router = await createRouterFn();
		const pending = router.navigate({
			to: path,
		});
		await vi.waitFor(() => expect(signal).toBeDefined());
		await router.navigate({
			to: "/my/profile",
		});
		expect(signal?.aborted).toBe(true);
		response.resolve([]);
		await pending;
		expect(router.state.location.pathname).toBe("/my/profile");
		expect(router.state.matches.at(-1)?.status).toBe("success");
		expect(readFn).toHaveBeenCalledOnce();
	},
);

// @vitest-environment jsdom
import { createMemoryHistory } from "@tanstack/react-router";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";
import type { LicenseSchema } from "~/stripe/schema/LicenseSchema";

const rpc = vi.hoisted(() => ({
	licensesFn: vi.fn<() => Promise<LicenseSchema.Type[]>>(),
}));
vi.mock("~/stripe/serverfn/StripeServerFns", () => ({
	stripeLicensesFn: rpc.licensesFn,
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
	readWebsiteImageSourceFn: () => "",
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));

it("invalidates retained ownership and its mounted Atom on either Checkout return without treating the marker as purchase evidence", async () => {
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
		rpc.licensesFn.mockReset().mockResolvedValue([]);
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
					rendererRuntime: runtime,
					documentScope: scope,
				}),
			);
			router.routesById["/my"].options.beforeLoad = undefined;
			router.update({
				context: router.options.context,
				history: createMemoryHistory({
					initialEntries: [
						`/my/dashboard/catalog?checkout=${checkout}`,
					],
				}),
			});
			const calls = rpc.licensesFn.mock.calls.length;
			await router.load();
			await Effect.runPromise(catalog.readFx);
			await new Promise((resolveFn) => setTimeout(resolveFn, 0));
			expect(router.state.matches.at(-1)?.status).toBe("success");
			expect(rpc.licensesFn.mock.calls.length).toBeGreaterThan(calls);
			const current = registry.get(atom);
			expect(current).not.toBe(cached);
			if (current._tag !== "Success") throw new Error("Catalogue did not settle.");
			expect(current.value.licenses).toMatchObject({
				_tag: "Success",
				success: [],
			});
		}
	} finally {
		unmountFn();
		registry.dispose();
		await runtime.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

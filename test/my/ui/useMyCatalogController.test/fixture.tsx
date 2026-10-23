import { RegistryContext, useAtomValue } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { Effect, Result } from "effect";
import { act, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";
import type { MyCatalog } from "~/my/service/MyCatalog";
import { useMyCatalogController } from "~/my/ui/useMyCatalogController";

export const createCatalogFn = (account: string) => {
	const readFn = vi.fn<() => MyCatalog.Snapshot>(() => ({
		sources: [],
		products: Result.succeed([]),
		entitlements: Result.succeed([
			{
				product: account,
				code: account,
				feature: "mini",
			},
		]),
	}));
	const refreshFn = vi.fn<() => MyCatalog["refreshFx"]>(() => Effect.void);
	const catalog: MyCatalog = {
		readFx: Effect.sync(readFn),
		readEntitlementsFx: Effect.succeed([]),
		refreshFx: Effect.suspend(refreshFn),
		invalidateFx: Effect.void,
		createCheckoutFx: () => Effect.die("Unexpected Checkout."),
	};
	return {
		catalog,
		readFn,
		refreshFn,
	};
};

export const createFixtureFn = () => {
	const parent = createRootRoute();
	const home = createRoute({
		getParentRoute: () => parent,
		path: "/my/serakki/home",
	});
	const hub = createRoute({
		getParentRoute: () => parent,
		path: "/my/hub",
	});
	const router = createRouter({
		routeTree: parent.addChildren([
			home,
			hub,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/my/serakki/home",
			],
		}),
	});
	const loaded = router.load();
	const registries = [
		AtomRegistry.make(),
	];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let output: useMyCatalogController.Output | undefined;
	function Probe({ catalog }: { readonly catalog: MyCatalog }) {
		const current = useMyCatalogController({
			catalog,
		});
		output = current;
		return (
			<button
				disabled={current.retryBlocked}
				onClick={current.retryFn}
			>
				Refresh
			</button>
		);
	}
	function SharedProjection({ catalog }: { readonly catalog: MyCatalog }) {
		const result = useAtomValue(MyCatalogAtom(catalog));
		return (
			<output>
				{result._tag === "Success" && result.value.entitlements._tag === "Success"
					? result.value.entitlements.success.map(({ product }) => product).join(",")
					: "Reading"}
			</output>
		);
	}
	const renderFn = async ({
		catalog,
		show = true,
		shared,
		registry = registries[0],
	}: {
		readonly catalog: MyCatalog;
		readonly show?: boolean;
		readonly shared?: MyCatalog;
		readonly registry?: AtomRegistry.AtomRegistry;
	}) => {
		if (!registries.includes(registry)) registries.push(registry);
		await loaded;
		await act(() =>
			root.render(
				<RouterContextProvider router={router}>
					<RegistryContext value={registry}>
						<Suspense fallback="Reading catalog">
							{show && <Probe catalog={catalog} />}
							{shared && <SharedProjection catalog={shared} />}
						</Suspense>
					</RegistryContext>
				</RouterContextProvider>,
			),
		);
	};
	return {
		container,
		router,
		registry: registries[0],
		renderFn,
		readOutputFn: () => {
			if (!output) throw new Error("No committed catalog controller.");
			return output;
		},
		closeFn: async () => {
			await act(() => root.unmount());
			for (const registry of registries) registry.dispose();
			router.history.destroy();
			container.remove();
		},
	};
};

export const createCleanupFn = () => {
	const started = Promise.withResolvers<void>();
	const released = Promise.withResolvers<void>();
	const finished = Promise.withResolvers<void>();
	const cleanupFx = Effect.promise(async () => {
		started.resolve();
		await released.promise;
		finished.resolve();
	});
	return {
		started,
		released,
		finished,
		cleanupFx,
	};
};

// @vitest-environment jsdom
import { act, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RegistryContext } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	type RootRouteOptions,
} from "@tanstack/react-router";
import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { getRouter } from "~/router";
import { MyCatalog } from "~/my/ui/MyCatalog";
import { useMyCatalogController } from "~/my/ui/useMyCatalogController";

function CatalogView({ catalog }: { readonly catalog: Catalog }) {
	const controller = useMyCatalogController({
		catalog,
	});
	return <MyCatalog controller={controller} />;
}
import type { MyCatalog as Catalog } from "~/my/service/MyCatalog";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	{
		runtime: "game",
		channel: "premium",
		feature: "serakki",
		desktop: "desktop-serakki",
		packageId: "My / exact.pack?#",
	},
	{
		runtime: "mini",
		channel: "public",
		feature: "mini",
		desktop: "desktop-mini",
		packageId: "serakki-mini",
	},
] as const)(
	"starts the selected owned $runtime pack with existing edition grants, without preloading another Game",
	async ({ runtime, channel, feature, desktop, packageId }) => {
		const grants: string[] = [
			desktop,
			runtime === "mini" ? "serapack-mini" : `serapack-${packageId}`,
		];
		const readFn = vi.fn(
			() =>
				({
					sources: [
						{
							url: "https://premium.test/",
							status: "ready",
							catalog: {
								url: "https://premium.test/",
								channel,
								games: [
									{
										projectId: packageId,
										title: "Exact pack",
										runtime,
										version: "1.0",
										hash: "a".repeat(64),
										packUrl: "https://premium.test/selected/pack.json",
									},
								],
							},
						},
					],
					products: Result.succeed([
						{
							id: "product",
							license: "selected",
							stage: "released",
							name: "Selected pack",
							prices: [],
							discount: null,
							type: channel,
							kind: "application",
							pack: packageId,
						},
					]),
					entitlements: Result.succeed(
						grants.map((feature) => ({
							product: "product",
							code: "selected",
							feature,
						})),
					),
				}) satisfies Catalog.Snapshot,
		);
		const catalog: Catalog = {
			readEntitlementsFx: Effect.sync(() =>
				grants.map((feature) => ({
					product: "product",
					code: "selected",
					feature,
				})),
			),
			readFx: Effect.sync(readFn),
			refreshFx: Effect.void,
			invalidateFx: Effect.void,
			createCheckoutFx: () => Effect.die("Entry never creates Checkout."),
		};
		const registry = AtomRegistry.make();
		const router = getRouter();
		const enterFn = vi.fn();
		router.routesById["/my"].options.beforeLoad = undefined;
		router.routesById["/my"].update({
			component: Outlet,
		});
		router.routesById["/my/serakki/home"].options.beforeLoad = undefined;
		router.routesById["/my/serakki/home"].update({
			component: () => (
				<Suspense>
					<CatalogView catalog={catalog} />
				</Suspense>
			),
		});
		// Route admission is independently proved; this boundary observes the selected package.
		router.routesById["/my/game/$packageId"].options.beforeLoad = ({ params }) => {
			enterFn(params.packageId);
		};
		router.routesById["/my/game/$packageId"].update({
			component: () => null,
		});
		const rootOptions = {
			component: () => (
				<RegistryContext value={registry}>
					<Outlet />
				</RegistryContext>
			),
			shellComponent: ({ children }) => children,
		} satisfies RootRouteOptions;
		router.routeTree.update(rootOptions);
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					"/my/serakki/home",
				],
			}),
		});
		const element = document.createElement("div");
		document.body.append(element);
		const root = createRoot(element);
		try {
			await act(async () => {
				await router.load();
				root.render(<RouterProvider router={router} />);
			});
			expect(element.querySelector('[data-action^="play serapack"]')).toBeNull();
			expect(enterFn).not.toHaveBeenCalled();
			grants.push(feature);
			await act(async () => {
				registry.refresh(MyCatalogAtom(catalog));
			});
			const play = element.querySelector('[data-action^="play serapack"]');
			if (!(play instanceof HTMLAnchorElement))
				throw new Error("Missing selected pack entry.");
			expect(play.getAttribute("href")).toBe(
				router.buildLocation({
					to: "/my/game/$packageId/board",
					params: {
						packageId,
					},
					search: {},
				}).href,
			);
			await act(async () => {
				play.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				);
				await new Promise((resolveFn) => setTimeout(resolveFn, 100));
			});
			expect(enterFn).not.toHaveBeenCalled();
			await act(async () => {
				play.click();
				await vi.waitFor(() => expect(enterFn).toHaveBeenCalledExactlyOnceWith(packageId));
			});
			expect(
				router.state.matches.find((match) => match.routeId === "/my/game/$packageId")
					?.params.packageId,
			).toBe(packageId);
			expect(readFn).toHaveBeenCalledTimes(2);
		} finally {
			await act(() => root.unmount());
			registry.dispose();
			router.history.destroy();
			element.remove();
		}
	},
);

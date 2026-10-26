import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	type RootRouteOptions,
} from "@tanstack/react-router";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import { act, Suspense } from "react";
import { RegistryContext } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { MySerakkiHome } from "~/my/ui/MySerakkiHome";
import { MyMiniHome } from "~/my/ui/MyMiniHome";
import { Route as MiniHomeRoute } from "~/@routes/my/mini/home";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { Route as GamesRoute } from "~/@routes/my/hub";
import { Route as ProfileRoute } from "~/@routes/my/profile";
import { MyGames } from "~/my/ui/MyGames";
import { MyProfile } from "~/my/ui/MyProfile";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import { MyCatalog } from "~/my/service/MyCatalog";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

export async function mountEntryFn(path = "/my/hub") {
	const scope = Scope.makeUnsafe();
	const signOutFn = vi.fn();
	const auth: BrowserAuth = {
		user: {
			id: "account-a",
			email: "a@example.test",
		},
		fetchFn: vi.fn<typeof fetch>(),
		isRevokedFn: () => false,
		signOutFx: Effect.sync(signOutFn),
	};
	const publicFetchFn = vi.fn<typeof fetch>(async (input) => {
		if (String(input).endsWith("/catalog/stripe.json")) return Response.json([]);
		const url = new URL("../../", String(input)).href;
		const mini = url === "https://public.example.test/";
		const projectId = mini ? "serakki-mini" : "serakki";
		return Response.json({
			url,
			channel: mini ? "public" : "premium",
			games: [
				{
					projectId,
					title: mini ? "Mini from CDN" : "Serakki from CDN",
					version: "1.0",
					hash: "a".repeat(64),
					packUrl: `${url}${projectId}/pack.json`,
				},
			],
		});
	});
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [
				"https://premium.example.test/",
				"https://public.example.test/",
			],
			fetchFn: auth.fetchFn,
			publicFetchFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const registry = AtomRegistry.make();
	const context = Context.make(MyCatalog, catalog).pipe(
		Context.add(AtomRegistry.AtomRegistry, registry),
		Context.add(BackendConnection, {
			baseUrl: "https://api.example.test",
			clientId: "fixture-client",
			fetchFn: auth.fetchFn,
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
		}),
	);
	const runtime = ManagedRuntime.make(
		Layer.succeedContext(Context.makeUnsafe<unknown>(context.mapUnsafe)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: runtime,
			documentScope: scope,
		}),
	);
	const rootOptions = {
		component: () => (
			<RegistryContext value={registry}>
				<Outlet />
			</RegistryContext>
		),
		shellComponent: ({ children }) => children,
	} satisfies RootRouteOptions;
	router.routeTree.update(rootOptions);
	router.routesById["/my"].update({
		component: () => (
			<MyAuthContext value={auth}>
				<Outlet />
			</MyAuthContext>
		),
	});
	const enterGameFn = vi.fn();
	const preferencesReadFn = vi.fn();
	const cloudPreferencesFx = Effect.runSync(
		Effect.cached(
			path === "/my/serakki/home"
				? Effect.sync(preferencesReadFn)
				: Effect.die("Mini, Hub and Profile entry must not read preferences."),
		),
	);
	// Keep the actual Mini link and route identity; Game lifecycle has its own boundary tests.
	router.routesById["/my/game/$packageId"].options.beforeLoad = ({ params }) => {
		enterGameFn(params.packageId);
	};
	router.routesById["/my/game/$packageId"].update({
		component: () => null,
	});
	// Studio admission stays real; project-list lifecycle has its own boundary suite.
	router.routesById["/my/studio/home"].options.loader = undefined;
	router.routesById["/my/studio/home"].update({
		component: () => null,
	});
	// Keep the real loader-to-view binding without timing the first React.lazy import.
	router.routesById["/my/hub"].update({
		component: () => {
			const { hasMini, hasSerakki, hasStudio } = GamesRoute.useLoaderData();
			return (
				<MyGames
					hasMini={hasMini}
					hasSerakki={hasSerakki}
					hasStudio={hasStudio}
				/>
			);
		},
	});
	router.routesById["/my/profile"].update({
		component: () => {
			const {
				access: { hasMini, hasSerakki, hasStudio },
				contracts,
			} = ProfileRoute.useLoaderData();
			return (
				<MyProfile
					hasMini={hasMini}
					hasSerakki={hasSerakki}
					hasStudio={hasStudio}
					contracts={contracts}
				/>
			);
		},
	});
	router.routesById["/my/serakki/home"].update({
		component: () => (
			<Suspense>
				<MySerakkiHome catalog={catalog} />
			</Suspense>
		),
	});
	router.routesById["/my/mini/home"].update({
		component: () => {
			const { entitlements } = MiniHomeRoute.useRouteContext();
			return (
				<MyMiniHome
					hasSerakki={entitlements.some(({ feature }) => feature === "serakki")}
					hasDesktopAccess={entitlements.some(
						({ feature }) => feature === "desktop-mini",
					)}
				/>
			);
		},
	});
	router.update({
		context: {
			...router.options.context,
			cloudActivationFx: Effect.succeed({
				cloudAuth: auth,
				rendererRuntime: runtime,
				cloudPreferencesFx,
			}),
		},
		history: createMemoryHistory({
			initialEntries: [
				path,
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	await act(async () => {
		await router.load();
		root.render(<RouterProvider router={router} />);
	});
	return {
		auth,
		catalog,
		publicFetchFn,
		router,
		container,
		enterGameFn,
		preferencesReadFn,
		signOutFn,
		async closeFn() {
			await act(async () => root.unmount());
			container.remove();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			registry.dispose();
			await runtime.dispose();
		},
	};
}

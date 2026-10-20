import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	type RootRouteOptions,
} from "@tanstack/react-router";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import { Route as GamesRoute } from "~/@routes/my/games";
import { Route as ProfileRoute } from "~/@routes/my/profile";
import { MyGames } from "~/my/ui/MyGames";
import { MyProfile } from "~/my/ui/MyProfile";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import { MyCatalog } from "~/my/service/MyCatalog";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";

export async function mountEntryFn(path = "/my/games") {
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
	const publicFetchFn = vi.fn<typeof fetch>(async () => {
		throw new Error("Mini entry must not read public catalogs.");
	});
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [
				"https://packs.example.test/",
			],
			fetchFn: auth.fetchFn,
			publicFetchFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const context = Context.make(MyCatalog, catalog);
	const runtime = ManagedRuntime.make(
		Layer.succeedContext(Context.makeUnsafe<unknown>(context.mapUnsafe)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime: runtime,
			documentScope: scope,
		}),
	);
	const rootOptions = {
		component: Outlet,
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
	// Keep the actual Mini link and route identity; Game lifecycle has its own boundary tests.
	router.routesById["/my/game/$packageId"].options.beforeLoad = ({ params }) => {
		enterGameFn(params.packageId);
	};
	router.routesById["/my/game/$packageId"].update({
		component: () => null,
	});
	// Keep the real loader-to-view binding without timing the first React.lazy import.
	router.routesById["/my/games"].update({
		component: () => {
			const { hasMini, hasSerakki } = GamesRoute.useLoaderData();
			return (
				<MyGames
					hasMini={hasMini}
					hasSerakki={hasSerakki}
				/>
			);
		},
	});
	router.routesById["/my/profile"].update({
		component: () => {
			const { hasMini, hasSerakki } = ProfileRoute.useLoaderData();
			return (
				<MyProfile
					hasMini={hasMini}
					hasSerakki={hasSerakki}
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
				cloudPreferencesFx: Effect.die("Mini entry must not read preferences."),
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
		signOutFn,
		async closeFn() {
			await act(async () => root.unmount());
			container.remove();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await runtime.dispose();
		},
	};
}

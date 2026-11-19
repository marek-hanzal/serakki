import { createContext, useContext, act } from "react";
import { createRoot } from "react-dom/client";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { afterEach, vi } from "vitest";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { useMainMenuController } from "~/launcher/ui/useMainMenuController";
import { MainMenu } from "~/launcher/ui/MainMenu";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.restoreAllMocks();
});

const InputContext = createContext<useMainMenuController.Props | undefined>(undefined);
export const saves: readonly GameSaveStorage.Slot[] = [
	{
		slot: "current",
		savedAt: 1,
	},
];

export const mountMainMenuFn = async (beforeLoadFn = () => Promise.resolve()) => {
	const links: MainMenu.GameLinkProps[] = [];
	const Menu = () => {
		const input = useContext(InputContext);
		if (!input) throw new Error("Missing menu input.");
		return (
			<MainMenu
				{...input}
				catalogPending={input.packageId === null}
				renderGameLinkFn={(link) => {
					links.push(link);
					const Link = link.primary ? PrimaryButtonLink : LinkButtonLink;
					return (
						<Link
							data-action={link.newGame ? "start new game" : "continue game"}
							to="/desktop/enter-game/$packageId"
							params={{
								packageId: input.packageId ?? "unavailable",
							}}
							search={
								link.newGame
									? {
											newGame: true,
										}
									: {}
							}
							preload={false}
							disabled={link.disabled}
							onClick={(event) => {
								if (
									// biome-ignore lint/plugin/review-long-condition: The fixture preserves native navigation for non-primary and modified clicks, as the launcher does.
									event.button !== 0 ||
									event.metaKey ||
									event.altKey ||
									event.ctrlKey ||
									event.shiftKey
								)
									return;
								if (!event.defaultPrevented && !link.admitFn())
									event.preventDefault();
							}}
						>
							{link.children}
						</Link>
					);
				}}
			/>
		);
	};
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const desktop = createRoute({
		getParentRoute: () => rootRoute,
		path: "desktop",
	});
	const launcher = createRoute({
		getParentRoute: () => desktop,
		id: "_launcher",
	});
	const menu = createRoute({
		getParentRoute: () => launcher,
		path: "main-menu",
		component: Menu,
	});
	const target = createRoute({
		getParentRoute: () => desktop,
		path: "enter-game/$packageId",
		beforeLoad: beforeLoadFn,
		component: () => <div data-ui="AcceptedGame" />,
	});
	const settings = createRoute({
		getParentRoute: () => launcher,
		path: "settings",
		beforeLoad: beforeLoadFn,
		component: () => <div data-ui="OtherPage" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			desktop.addChildren([
				launcher.addChildren([
					menu,
					settings,
				]),
				target,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/main-menu",
			],
		}),
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
	});
	const navigation = vi.spyOn(router, "navigate");
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
		router.history.destroy();
	});
	await router.load();
	const renderFn = (input: useMainMenuController.Props) =>
		act(async () =>
			root.render(
				<InputContext.Provider value={input}>
					<RouterProvider router={router} />
				</InputContext.Provider>,
			),
		);
	await renderFn({
		packageId: "alpha",
		saves,
	});
	const armFn = async () => {
		const button = host.querySelector<HTMLButtonElement>('[data-action="start new game"]');
		if (!button) throw new Error("Missing New Game confirmation button.");
		await act(async () => button.click());
	};
	const confirmedFn = () =>
		host.querySelector<HTMLAnchorElement>('[data-ui="MainMenuNewGameConfirmation"] a');
	return {
		host,
		router,
		navigation,
		links,
		renderFn,
		armFn,
		confirmedFn,
	};
};

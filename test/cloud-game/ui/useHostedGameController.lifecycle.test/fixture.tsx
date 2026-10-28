import type { RootRouteOptions, RouteComponent } from "@tanstack/react-router";
import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	useParams,
	useLoaderData,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";
import { getRouter } from "../../../../src/router";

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
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));
import { useHostedGameController } from "../../../../src/cloud-game/ui/useHostedGameController";

/** Real keyed package retirement and native navigation around the installed owner. */
export const mountGameRouteFn = async (
	returnToMyFn: () => void = () => undefined,
	waitForInitialGame = true,
	component?: RouteComponent,
) => {
	const controllers = new Map<string, useHostedGameController.Output>();
	const Session = ({ packageId }: { readonly packageId: string }) => {
		const routeLease = useLoaderData({
			from: "/my/game/$packageId",
		});
		const controller = useHostedGameController({
			routeLease,
			packageId,
			returnToMyFn,
		});
		controllers.set(packageId, controller);
		return (
			<div
				data-ui="LifecycleGame"
				data-package-id={packageId}
			/>
		);
	};
	const Package = () => {
		const { packageId } = useParams({
			from: "/my/game/$packageId",
		});
		return (
			<Session
				key={packageId}
				packageId={packageId}
			/>
		);
	};
	const router = getRouter();
	router.routesById["/my"].options.beforeLoad = undefined;
	router.routesById["/my"].update({
		component: Outlet,
	});
	router.routesById["/my/game/$packageId"].options.beforeLoad = undefined;
	const rootOptions = {
		component: () => <Outlet />,
		shellComponent: ({ children }) => children,
	} satisfies RootRouteOptions;
	router.routeTree.update(rootOptions);
	router.routesById["/my/game/$packageId"].update({
		component: component ?? Package,
	});
	router.routesById["/my/hub"].update({
		component: () => null,
	});
	const initial = router.buildLocation({
		to: "/my/game/$packageId/board",
		params: {
			packageId: "A",
		},
		search: {},
	});
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/hub",
				initial.href,
			],
		}),
	});
	const host = document.createElement("div");
	const root = createRoot(host);
	await act(async () => {
		await router.load();
		root.render(<RouterProvider router={router} />);
	});
	const readControllerFn = (packageId: string) => {
		const controller = controllers.get(packageId);
		if (controller === undefined) throw new Error(`Missing ${packageId} controller.`);
		return controller;
	};
	const waitForPlayingFn = async (packageId: string) => {
		// Lifecycle scenarios request an entered Game; the entry-gate suite proves admission before this action.
		await enterFn(packageId);
		await vi.waitFor(async () => {
			await act(async () => undefined);
			const state = readControllerFn(packageId).state;
			if (state.kind === "failed") throw state.error;
			expect(state.kind).toBe("playing");
		});
	};
	const enterFn = async (packageId: string) => {
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(readControllerFn(packageId).state.kind).not.toBe("loading");
		});
		if (readControllerFn(packageId).state.kind !== "welcome") return;
		await act(async () => {
			await readControllerFn(packageId).enterFn();
		});
	};
	if (waitForInitialGame) await waitForPlayingFn("A");
	return {
		host,
		router,
		readControllerFn,
		enterFn,
		waitForPlayingFn,
		navigateToBFn: () =>
			act(async () => {
				void router.navigate({
					to: "/my/game/$packageId/board",
					params: {
						packageId: "B",
					},
					search: {},
				});
			}),
		unmountFn: () => act(async () => root.unmount()),
	};
};

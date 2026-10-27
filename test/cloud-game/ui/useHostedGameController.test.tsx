// @vitest-environment jsdom
import type { RootRouteOptions } from "@tanstack/react-router";
import {
	createMemoryHistory,
	RouterProvider,
	Outlet,
	useParams,
	useSearch,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { getRouter } from "../../../src/router";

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
import { useHostedGameController } from "../../../src/cloud-game/ui/useHostedGameController";

const probes = vi.hoisted(() => ({
	acquireFx: vi.fn(),
	resolveFn: vi.fn(),
}));
vi.mock("../../../src/cloud-game/fx/createCloudGameSessionFx", () => ({
	createCloudGameSessionFx: () =>
		Effect.succeed({
			acquireFx: probes.acquireFx,
			runFx: (effect: Effect.Effect<unknown, unknown>) => effect,
		}),
}));
vi.mock("../../../src/cloud-game/fx/resolveHostedGameEntryFx", () => ({
	resolveHostedGameEntryFx: (entry: unknown) => {
		probes.resolveFn(entry);
		return Effect.succeed({
			packageId: "~exact.game",
			title: "Exact game",
			confirmNewGame: true,
		});
	},
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: Effect.runPromiseExit,
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("consumes New Game intent and retains one installed session across child routes", async () => {
	const retainedResource = {
		session: "same exact resource",
	};
	probes.acquireFx.mockReturnValue(Effect.succeed(retainedResource));
	let controller: useHostedGameController.Output | undefined;
	const Probe = () => {
		const entry = useSearch({
			from: "/my/game/$packageId",
		});
		const { packageId } = useParams({
			from: "/my/game/$packageId",
		});
		controller = useHostedGameController({
			packageId,
			newGame: entry.newGame,
			returnToMyFn: () => undefined,
		});
		return null;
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
		component: Probe,
	});
	const entryLocation = router.buildLocation({
		to: "/my/game/$packageId/settings",
		params: {
			packageId: "~exact.game",
		},
		search: {
			newGame: true,
		},
	});
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				entryLocation.href,
			],
		}),
	});
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () => {
			await router.load();
			root.render(<RouterProvider router={router} />);
		});
		await act(async () => {
			await vi.waitFor(() => expect(controller?.state.kind).toBe("confirm-new"));
		});
		expect(probes.acquireFx).not.toHaveBeenCalled();
		await act(async () => controller?.startFn(true));
		expect(controller?.state.kind).toBe("welcome");
		expect(probes.acquireFx).not.toHaveBeenCalled();
		expect(router.state.location.pathname).toBe(entryLocation.pathname);
		expect(
			new URL(router.state.location.href, "https://game.test").searchParams.has("newGame"),
		).toBe(false);
		await act(async () => {
			await controller?.enterFn();
		});
		expect(controller?.state).toEqual({
			kind: "playing",
			resource: retainedResource,
		});
		await act(async () => {
			await router.navigate({
				to: "/my/game/$packageId/cheats",
				params: {
					packageId: "~exact.game",
				},
				search: {},
			});
		});
		expect(controller?.state).toEqual({
			kind: "playing",
			resource: retainedResource,
		});
		expect(probes.resolveFn).toHaveBeenCalledOnce();
		expect(probes.acquireFx).toHaveBeenCalledTimes(1);
		expect(probes.acquireFx).toHaveBeenCalledWith("~exact.game", true);
	} finally {
		await act(async () => root.unmount());
	}
});

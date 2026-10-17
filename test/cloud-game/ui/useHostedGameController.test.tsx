// @vitest-environment jsdom
import type { RootRouteOptions } from "@tanstack/react-router";
import {
	createMemoryHistory,
	Navigate,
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
	readWebsiteImageSourceFn: () => "",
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
import { useHostedDefaultGameController } from "../../../src/cloud-game/ui/useHostedDefaultGameController";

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
			confirmNewGame: false,
		});
	},
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: Effect.runPromiseExit,
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	false,
	true,
])("retains one installed session while child routes change with newGame=%s", async (newGame) => {
	const retainedResource = {
		session: "same exact resource",
	};
	probes.acquireFx.mockReturnValue(Effect.succeed(retainedResource));
	let controller: useHostedGameController.Output | undefined;
	const Probe = () => {
		const entry = useSearch({
			from: "/my/game",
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
	router.routesById["/my/game"].options.beforeLoad = undefined;
	router.routesById["/my/game"].update({
		component: Outlet,
	});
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
			newGame: newGame ? true : undefined,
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
			await vi.waitFor(() => expect(controller?.state.kind).toBe("playing"));
		});
		expect(router.state.location.pathname).toBe(entryLocation.pathname);
		expect(
			new URL(router.state.location.href, "https://game.test").searchParams.has("newGame"),
		).toBe(false);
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
		expect(probes.resolveFn).toHaveBeenCalledTimes(newGame ? 1 : 0);
		expect(probes.acquireFx).toHaveBeenCalledTimes(1);
		expect(probes.acquireFx).toHaveBeenCalledWith("~exact.game");
	} finally {
		await act(async () => root.unmount());
	}
});

it("replaces the default entry with typed package params and preserves the one-shot intent", async () => {
	const DefaultProbe = () => {
		const entry = useHostedDefaultGameController();
		if (entry === undefined) return null;
		if ("error" in entry) throw entry.error;
		return (
			<Navigate
				to="/my/game/$packageId/board"
				params={{
					packageId: entry.packageId,
				}}
				search={{
					newGame: entry.newGame,
				}}
				replace
			/>
		);
	};
	const router = getRouter();
	router.routesById["/my"].options.beforeLoad = undefined;
	router.routesById["/my"].update({
		component: Outlet,
	});
	router.routesById["/my/game"].options.beforeLoad = undefined;
	router.routesById["/my/game"].update({
		component: Outlet,
	});
	const rootOptions = {
		component: () => <Outlet />,
		shellComponent: ({ children }) => children,
	} satisfies RootRouteOptions;
	router.routeTree.update(rootOptions);
	router.routesById["/my/game/"].update({
		component: DefaultProbe,
	});
	router.routesById["/my/game/$packageId"].update({
		component: () => null,
	});
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/game?newGame=true",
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
			await vi.waitFor(() =>
				expect(
					router.state.matches.find((match) => match.routeId === "/my/game/$packageId")
						?.params.packageId,
				).toBe("~exact.game"),
			);
		});
		expect(router.state.location.search).toMatchObject({
			newGame: true,
		});
		expect(probes.resolveFn).toHaveBeenCalledExactlyOnceWith({});
		expect(probes.acquireFx).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
	}
});

// @vitest-environment jsdom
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
import { getRouter } from "../../../web/game/src/router";
import { useHostedGameController } from "../../../web/game/src/game-entry/ui/useHostedGameController";
import { useHostedDefaultGameController } from "../../../web/game/src/game-entry/ui/useHostedDefaultGameController";

const probes = vi.hoisted(() => ({
	acquireFx: vi.fn(),
	resolveFn: vi.fn(),
}));
vi.mock("../../../web/game/src/game-entry/fx/acquireHostedGameFx", () => ({
	acquireHostedGameFx: probes.acquireFx,
}));
vi.mock("../../../web/game/src/game-entry/fx/resolveHostedGameEntryFx", () => ({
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

it("retains one installed session while one-shot search and child routes change", async () => {
	const retainedResource = {
		session: "same exact resource",
	};
	probes.acquireFx.mockReturnValue(Effect.succeed(retainedResource));
	let controller: useHostedGameController.Output | undefined;
	const Probe = () => {
		const entry = useSearch({
			from: "__root__",
		});
		const { packageId } = useParams({
			from: "/$packageId",
		});
		controller = useHostedGameController({
			packageId,
			newGame: entry.newGame,
			returnToMyFn: () => undefined,
		});
		return null;
	};
	const router = getRouter();
	router.routeTree.update({
		component: () => <Outlet />,
		shellComponent: ({ children }) => children,
	});
	router.routesById["/$packageId"].update({
		component: Probe,
	});
	const entryLocation = router.buildLocation({
		to: "/$packageId/settings/",
		params: {
			packageId: "~exact.game",
		},
		search: {
			newGame: true,
		},
	});
	router.update({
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
				to: "/$packageId/cheats/",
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
		expect(probes.resolveFn).toHaveBeenCalledTimes(1);
		expect(probes.acquireFx).toHaveBeenCalledTimes(1);
		expect(probes.acquireFx).toHaveBeenCalledWith("~exact.game");
	} finally {
		await act(async () => root.unmount());
	}
});

it("replaces the default entry with typed package params and preserves the one-shot intent", async () => {
	const DefaultProbe = () => {
		useHostedDefaultGameController();
		return null;
	};
	const router = getRouter();
	router.routeTree.update({
		component: () => <Outlet />,
		shellComponent: ({ children }) => children,
	});
	router.routesById["/"].update({
		component: DefaultProbe,
	});
	router.routesById["/$packageId"].update({
		component: () => null,
	});
	router.update({
		history: createMemoryHistory({
			initialEntries: [
				"/?newGame=true",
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
				expect(router.state.matches.at(-1)?.params.packageId).toBe("~exact.game"),
			);
		});
		expect(router.state.matches.at(-1)?.search.newGame).toBe(true);
		expect(probes.resolveFn).toHaveBeenCalledExactlyOnceWith({});
		expect(probes.acquireFx).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
	}
});

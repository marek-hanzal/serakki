// @vitest-environment jsdom
import type { RootRouteOptions } from "@tanstack/react-router";
import {
	createMemoryHistory,
	RouterProvider,
	Outlet,
	useParams,
	useLoaderData,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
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
	closedFn: vi.fn(),
}));
vi.mock("../../../src/cloud-game/fx/createCloudGameSessionFx", () => ({
	createCloudGameSessionFx: () =>
		Effect.gen(function* () {
			yield* Effect.addFinalizer(() => Effect.sync(probes.closedFn));
			return {
				acquireFx: probes.acquireFx,
				runFx: (effect: Effect.Effect<unknown, unknown>) => effect,
			};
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
		runSync: Effect.runSync,
		runPromise: Effect.runPromise,
		runPromiseExit: Effect.runPromiseExit,
	},
}));
vi.mock("~/game-onboarding/fx/prepareGameEntryFx", () => ({
	prepareGameEntryFx: () =>
		Effect.succeed({
			config: prepareGameConfigFn(testGameDirectoryConfig),
			tutorialSeen: true,
			resolveResourceFn: () => undefined,
		}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retires animated New Game publication and retains its successor across child routes", async () => {
	const originalTransition = Object.getOwnPropertyDescriptor(document, "startViewTransition");
	const finished = Promise.withResolvers<void>();
	const updated = Promise.withResolvers<void>();
	const skippedFn = vi.fn();
	let updateFirstFn = async () => {};
	let first = true;
	const startFn: Document["startViewTransition"] = (options) => {
		const updateFn = typeof options === "function" ? options : options?.update;
		if (first) {
			first = false;
			updateFirstFn = async () => {
				await updateFn?.();
				updated.resolve();
			};
			return {
				finished: finished.promise,
				ready: updated.promise,
				updateCallbackDone: updated.promise,
				skipTransition: skippedFn,
				types: new Set<string>(),
			} satisfies ViewTransition;
		}
		const completion = Promise.resolve().then(() => updateFn?.());
		return {
			finished: completion,
			ready: completion,
			updateCallbackDone: completion,
			skipTransition: () => {},
			types: new Set<string>(),
		} satisfies ViewTransition;
	};
	const retainedResource = {
		session: "same exact resource",
	};
	probes.acquireFx.mockReturnValue(Effect.succeed(retainedResource));
	let controller: useHostedGameController.Output | undefined;
	const Probe = () => {
		const routeLease = useLoaderData({
			from: "/my/game/$packageId",
		});
		const { packageId } = useParams({
			from: "/my/game/$packageId",
		});
		controller = useHostedGameController({
			packageId,
			routeLease,
			returnToMyFn: () => undefined,
		});
		return null;
	};
	const router = getRouter();
	router.routesById["/my"].options.beforeLoad = undefined;
	router.routesById["/my"].update({
		component: Outlet,
	});
	router.routesById["/my/game/$packageId"].options.beforeLoad = ({ search }) => ({
		entryNewGame: search.newGame,
	});
	router.routesById["/my/hub"].update({
		component: () => null,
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
		to: "/my/game/$packageId/board",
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
		Object.defineProperty(document, "startViewTransition", {
			configurable: true,
			value: startFn,
		});
		const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
		let pendingEntry: Promise<void> | undefined;
		await act(async () => {
			pendingEntry = controller?.enterFn();
			void controller?.enterFn();
		});
		expect(probes.acquireFx).toHaveBeenCalledOnce();
		await act(async () => {
			await router.navigate({
				to: "/my/hub",
			});
		});
		expect(probes.closedFn).toHaveBeenCalledOnce();
		expect(skippedFn).toHaveBeenCalledOnce();
		await act(async () => {
			await updateFirstFn();
			finished.resolve();
			await pendingEntry;
		});
		expect(probes.acquireFx).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe("/my/hub");
		await act(async () => {
			await router.navigate({
				to: "/my/game/$packageId/board",
				params: {
					packageId: "~exact.game",
				},
				search: {
					newGame: true,
				},
			});
		});
		expect(controller?.state.kind).toBe("confirm-new");
		await act(async () => controller?.startFn(true));
		expect(controller?.state.kind).toBe("welcome");
		const acquisition = Promise.withResolvers<typeof retainedResource>();
		probes.acquireFx.mockReturnValueOnce(Effect.promise(() => acquisition.promise));
		let entering: Promise<void> | undefined;
		await act(async () => {
			entering = controller?.enterFn();
			void controller?.enterFn();
		});
		expect(controller?.state.kind).toBe("welcome");
		await act(async () => {
			acquisition.resolve(retainedResource);
			await entering;
		});
		expect(controller?.state).toEqual({
			kind: "playing",
			resource: retainedResource,
		});
		await act(async () => {
			await router.navigate({
				to: "/my/game/$packageId/board",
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
		expect(probes.resolveFn).toHaveBeenCalledTimes(2);
		expect(probes.acquireFx).toHaveBeenCalledTimes(2);
		expect(probes.acquireFx).toHaveBeenCalledWith("~exact.game", true);
		hidden.mockRestore();
	} finally {
		await act(async () => root.unmount());
		if (originalTransition === undefined)
			Reflect.deleteProperty(document, "startViewTransition");
		else Object.defineProperty(document, "startViewTransition", originalTransition);
		vi.restoreAllMocks();
	}
});

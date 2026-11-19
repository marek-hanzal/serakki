// @vitest-environment jsdom
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Exit, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioPlaybackEvent } from "~studio/studio-board/constant/StudioPlaybackEvent";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { StudioBoardPlayback } from "~studio/studio-board/ui/StudioBoardPlayback";
import { failedCreationProject as project } from "../fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("pauses the exact Board under a blocking shell while refusing resume and a retired listener", async () => {
	const scope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: () =>
					Effect.succeed({
						readUrlFn: () => "test:board",
					}),
			}),
		),
	);
	await Effect.runPromise(owner.syncFx(project));
	const state = SubscriptionRef.getUnsafe(owner.state);
	if (state.type !== "ready") throw new Error("Expected ready Board.");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(StudioBoardGameResourceOwnerAtom, owner);
	registry.mount(StudioProjectAtom(project.projectId));
	registry.set(StudioProjectAtom(project.projectId), {
		project,
	});
	const navigation = {
		enabled: false,
		canNavigateFn: () => false,
	};
	const rootRoute = createRootRoute();
	const boardRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId/board",
		component: () => (
			<StudioBoardPlayback
				game={state.resource.game}
				project={project}
			>
				<canvas />
			</StudioBoardPlayback>
		),
	});
	const outsideRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/projects",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			boardRoute,
			outsideRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/desktop/studio/${project.projectId}/board`,
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const registrations = vi.spyOn(HTMLElement.prototype, "addEventListener");
	const stopBoardFn = state.resource.game.observeBoardFn();
	try {
		await vi.waitFor(() => expect(state.resource.game.getViewFn().view.board).not.toBeNull());
		const board = state.resource.game.getViewFn().view.board;
		if (board === null) throw new Error("Missing published Board.");
		await act(async () => {
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<RegistryContext value={registry}>
						<StudioShellNavigationContext value={navigation}>
							<RouterProvider router={router} />
						</StudioShellNavigationContext>
					</RegistryContext>
				</StudioEntryProvider>,
			);
			await router.load();
		});
		const node = container.querySelector('[data-ui="StudioBoardPlayback"]');
		if (!node) throw new Error("Missing playback bridge.");
		expect(board.space).not.toBe(board.spaceUid);
		expect(node.getAttribute("data-ui-space")).toBe(String(board.space));
		expect(node.getAttribute("data-ui-space-uid")).toBe(String(board.spaceUid));
		const retained = registrations.mock.calls.find(
			([type]) => type === StudioPlaybackEvent,
		)?.[1];
		if (typeof retained !== "function") throw new Error("Missing playback listener.");
		const dispatchFn = (mode: "manual" | "default") =>
			new Promise<string | undefined>((resolve) =>
				node.dispatchEvent(
					new CustomEvent(StudioPlaybackEvent, {
						detail: {
							mode,
							replyFn: resolve,
						},
					}),
				),
			);
		let pauseError: string | undefined;
		await act(async () => {
			pauseError = await dispatchFn("manual");
		});
		expect(pauseError).toBeUndefined();
		expect(SubscriptionRef.getUnsafe(owner.manualMode)).toBe(true);
		expect(await dispatchFn("default")).toContain("blocks playback resume");
		expect(SubscriptionRef.getUnsafe(owner.manualMode)).toBe(true);
		await act(async () => {
			await router.navigate({
				to: "/desktop/projects",
			});
		});
		const replyFn = vi.fn();
		retained.call(
			node,
			new CustomEvent(StudioPlaybackEvent, {
				detail: {
					mode: "default",
					replyFn,
				},
			}),
		);
		expect(replyFn).toHaveBeenCalledWith("This Board no longer admits playback controls.");
		expect(SubscriptionRef.getUnsafe(owner.manualMode)).toBe(true);
	} finally {
		await act(async () => root.unmount());
		stopBoardFn();
		registrations.mockRestore();
		container.remove();
		registry.dispose();
		await Effect.runPromise(owner.shutdownFx);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		vi.unstubAllGlobals();
	}
});

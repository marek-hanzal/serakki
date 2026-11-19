import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
	Outlet,
} from "@tanstack/react-router";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";

import { RegistryContext } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import { act, createContext, use } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { StudioProjectReplacementBoundary } from "~studio/authoring-session/ui/StudioProjectReplacementBoundary";
import { useStudioBuildController } from "~studio/studio-build/ui/useStudioBuildController";
import { BuildCommandAtoms } from "~studio/studio-build/atom/BuildCommandAtoms";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";

import * as AsyncResult from "effect/reactivity/AsyncResult";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

/** Real native metadata/persistence; synthetic Build transport isolates renderer settlement from compilation. */
export const createFixtureFn = async (projectId: string) => {
	const harness = await createProjectTestHarness("serakki-build-publication-");
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository, projectId);
	const releaseProjects = [
		RendererAtomRegistry.mount(StudioProjectAtom(projectId)),
	];
	RendererAtomRegistry.set(
		GameDirectoryCatalogOwnerAtom,
		RendererRuntime.runSync(GameDirectoryCatalog),
	);
	let changedFn: ((projectId: string) => void) | undefined;
	const readProjectFn = vi.fn(async (requestedId: string) => {
		const source = await Effect.runPromise(repository.readProjectFx(requestedId));
		if (source === null) throw new Error("Missing project");
		return {
			type: "success" as const,
			value: serializeProjectFn(source),
		};
	});
	const saveVersionFn = async (request: TestStudioProjectTransport.SaveBuildVersionRequest) => ({
		type: "success" as const,
		value: await Effect.runPromise(repository.saveBuildVersionFx(request)),
	});
	const saveBuildVersionFn = vi.fn(saveVersionFn);
	const diagnostics: ReadonlyArray<GameDiagnosticSchema.Type> = [];
	const buildProjectFn = vi.fn(async (request: TestStudioProjectTransport.BuildRequest) => {
		const source = await Effect.runPromise(repository.readProjectFx(request.projectId));
		if (source === null) throw new Error("Missing Build source");
		return {
			type: "success" as const,
			value: {
				projectId: source.projectId,
				revision: source.revision,
				version: formatVersionFn(source.version),
				contentHash: "a".repeat(64),
				size: 1,
				diagnostics,
				pack: {
					projectId: source.projectId,
					version: formatVersionFn(source.version),
					projectRevision: source.revision,
					serakki: SerakkiAppVersion,
					config: serializeCompiledGameConfigFn(source.config),
				},
				resources: source.resources.map(({ pack, ...resource }) => ({
					...resource,
					size: pack?.size ?? resource.size,
					version: pack?.version ?? resource.version,
					hash: "a".repeat(64),
				})),
			},
		};
	});
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn(
			(await Effect.runPromise(repository.refreshProjectFx(projectId))).project,
		),
	}));
	const awaitIdleFn = vi.fn(async () => {
		await Effect.runPromise(repository.awaitIdleFx);
		return {
			type: "success",
			value: undefined,
		};
	});
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			directory: {
				listFn: async () => [],
			},
			lifecycle: {
				readSimulationPauseFn: async () => ({
					revision: 0,
					paused: false,
				}),
				onSimulationPauseFn: () => () => undefined,
			},
			studio: {
				awaitIdleFn,
				readProjectFn,
				saveBuildVersionFn,
				buildProjectFn,
				refreshProjectFn,
				onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
					changedFn = listenerFn;
					return () => {
						changedFn = undefined;
					};
				},
			},
			studioMcp: {
				setProjectContextFn: async () => undefined,
				clearProjectContextFn: async () => undefined,
			},
		},
	});
	let controller: useStudioBuildController.Output | undefined;
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Build is not mounted");
		return controller;
	};
	const Probe = () => {
		controller = useStudioBuildController();
		return null;
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);

	let visible = true;
	const VisibilityContext = createContext(true);
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const studioRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const buildRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "build",
		component: () => (use(VisibilityContext) ? <Probe /> : null),
	});
	const otherRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "notes",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			studioRoute.addChildren([
				buildRoute,
				otherRoute,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/desktop/studio/${projectId}/build`,
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	const leaveFn = vi.fn(async () => undefined);
	const renderFn = (nextVisible = true, selected: ProjectPayloadSchema.Type = project) =>
		act(async () => {
			visible = nextVisible;
			const path = `/desktop/studio/${selected.projectId}/build`;
			if (router.state.location.pathname !== path)
				await router.navigate({
					href: path,
					ignoreBlocker: true,
				});
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<StudioProjectProvider loaded={selected}>
						<StudioEntryProvider value="/desktop/studio/$projectId">
							<StudioProjectReplacementBoundary>
								<StudioHostNavigationProvider
									value={{
										leaveFn,
									}}
								>
									<HotkeysProvider>
										<VisibilityContext value={visible}>
											<RouterProvider router={router} />
										</VisibilityContext>
									</HotkeysProvider>
								</StudioHostNavigationProvider>
							</StudioProjectReplacementBoundary>
						</StudioEntryProvider>
					</StudioProjectProvider>
				</RegistryContext.Provider>,
			);
		});

	await renderFn();
	await act(async () => {
		await vi.waitFor(() => expect(readProjectFn).toHaveBeenCalledOnce());
		await readProjectFn.mock.results[0]?.value;
	});
	return {
		project,
		router,
		awaitIdleFn,
		leaveFn,
		isPendingFn: () =>
			container.querySelector<HTMLButtonElement>('[data-ui="StudioExit"]')?.disabled,
		exitFn: () => container.querySelector<HTMLButtonElement>('[data-ui="StudioExit"]')?.click(),
		refreshFn: () =>
			container.querySelector<HTMLButtonElement>('[data-ui="StudioProjectRefresh"]')?.click(),
		repository,
		createProjectFn: async (id: string) => {
			const next = await harness.createProject(repository, id);
			releaseProjects.push(RendererAtomRegistry.mount(StudioProjectAtom(id)));
			RendererAtomRegistry.set(StudioProjectAtom(id), {
				project: next,
			});
			return next;
		},
		readControllerFn,
		readProjectFn,
		saveBuildVersionFn,
		saveVersionFn,
		buildProjectFn,
		refreshProjectFn,
		renderFn,
		publishVersionFn: (version: VersionPartsSchema.Type) =>
			act(async () => {
				await Effect.runPromise(
					repository.saveBuildVersionFx({
						projectId,
						version,
					}),
				);
				changedFn?.(projectId);
				await vi.waitFor(() => expect(readControllerFn().project.version).toEqual(version));
			}),
		buildFn: () =>
			act(async () => {
				const selectedId = readControllerFn().project.projectId;
				const previousBuilds = buildProjectFn.mock.calls.length;
				readControllerFn().buildFn();
				await vi.waitFor(() => {
					expect(buildProjectFn).toHaveBeenCalledTimes(previousBuilds + 1);
					const result = RendererAtomRegistry.get(BuildCommandAtoms.build(selectedId));
					if (AsyncResult.isFailure(result) && !result.waiting)
						throw Cause.squash(result.cause);
					expect(AsyncResult.isSuccess(result) && !result.waiting).toBe(true);
				});
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of releaseProjects) releaseFn();
			container.remove();
			Reflect.deleteProperty(window, "serakkiStudio");
			await harness.close();
		},
	};
};

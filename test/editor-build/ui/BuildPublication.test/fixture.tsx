import { RegistryContext } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectProvider } from "~/authoring-session/ui/useEditorProject";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import { useEditorBuildController } from "~/editor-build/ui/useEditorBuildController";
import { BuildCommandAtoms } from "~/editor-build/atom/BuildCommandAtoms";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";

/** Real native metadata/persistence; synthetic Build transport isolates renderer settlement from compilation. */
export const createFixtureFn = async (projectId: string) => {
	const harness = await createProjectTestHarness("serakki-build-publication-");
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository, projectId);
	const releaseProjects = [
		RendererAtomRegistry.mount(EditorProjectAtom(projectId)),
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
	const saveVersionFn = async (request: TestEditorProjectTransport.SaveBuildVersionRequest) => ({
		type: "success" as const,
		value: await Effect.runPromise(repository.saveBuildVersionFx(request)),
	});
	const saveBuildVersionFn = vi.fn(saveVersionFn);
	const buildProjectFn = vi.fn(async (request: TestEditorProjectTransport.BuildRequest) => {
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
				diagnostics: [],
			},
		};
	});
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn(await Effect.runPromise(repository.refreshProjectFx(projectId))),
	}));
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			lifecycle: {
				readTickTimeFn: async () => 0,
			},
			editor: {
				awaitIdleFn: async () => {
					await Effect.runPromise(repository.awaitIdleFx);
					return {
						type: "success",
						value: undefined,
					};
				},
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
			editorMcp: {
				setProjectContextFn: async () => undefined,
				clearProjectContextFn: async () => undefined,
			},
		},
	});
	let controller: useEditorBuildController.Output | undefined;
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Build is not mounted");
		return controller;
	};
	const Probe = () => {
		controller = useEditorBuildController();
		return null;
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const renderFn = (visible = true, selected: ProjectPayloadSchema.Type = project) =>
		act(async () => {
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<EditorProjectProvider loaded={selected}>
						<EditorProjectReplacementBoundary>
							{visible ? <Probe /> : null}
						</EditorProjectReplacementBoundary>
					</EditorProjectProvider>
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
		repository,
		createProjectFn: async (id: string) => {
			const next = await harness.createProject(repository, id);
			releaseProjects.push(RendererAtomRegistry.mount(EditorProjectAtom(id)));
			RendererAtomRegistry.set(EditorProjectAtom(id), {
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
			await RendererRuntime.runPromise(releaseCurrentEditorBoardGameFx);
			for (const releaseFn of releaseProjects) releaseFn();
			container.remove();
			Reflect.deleteProperty(window, "serakki");
			await harness.close();
		},
	};
};

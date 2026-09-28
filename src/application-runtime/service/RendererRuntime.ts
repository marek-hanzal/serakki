import { Effect, Layer, ManagedRuntime } from "effect";
import * as Atom from "effect/unstable/reactivity/Atom";
import * as AtomRegistry from "effect/unstable/reactivity/AtomRegistry";

import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorBuildRepository } from "~/editor-build/service/EditorBuildRepository";
import { createElectronEditorBuildRepositoryFx } from "~/editor-build/fx/createElectronEditorBuildRepositoryFx";
import { createElectronProjectRepositoryFx } from "~/project-authoring/fx/createElectronProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createElectronGameSaveStorageFx } from "~/game-persistence/fx/createElectronGameSaveStorageFx";

const RendererAtomRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry);

const EditorRepositoriesLayer = Layer.mergeAll(
	Layer.effect(EditorBuildRepository, createElectronEditorBuildRepositoryFx),
	Layer.effect(ProjectRepository, createElectronProjectRepositoryFx),
).pipe(Layer.provideMerge(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)));

const EditorUnsavedChangesLayer = Layer.effect(
	EditorUnsavedChanges,
	Effect.acquireRelease(
		createEditorUnsavedChangesOwnerFx().pipe(
			Effect.tap((owner) => Atom.set(EditorUnsavedChangesOwnerAtom, owner)),
		),
		() => Atom.set(EditorUnsavedChangesOwnerAtom, undefined),
	),
).pipe(Layer.provide(RendererAtomRegistryLayer));

const EditorBoardGameLayer = Layer.effectDiscard(
	Effect.acquireRelease(
		Effect.gen(function* () {
			const owner = yield* createEditorBoardGameResourceFx();
			yield* Atom.set(EditorBoardGameResourceOwnerAtom, owner);
			const activeCommands = new Map<string, AbortController>();
			const unsubscribeFn =
				(typeof window === "undefined"
					? undefined
					: window.serakki?.editorMcp?.onBoardCommandFn?.((request) => {
							const controller = new AbortController();
							activeCommands.set(request.id, controller);
							void RendererRuntime.runPromise(
								Effect.gen(function* () {
									const input = BoardCommandSchema.parse({
										commands: request.commands,
									});
									const project = yield* readProjectFx({
										projectId: request.projectId,
									});
									return yield* owner.runCommandsFx(project, input.commands);
								}),
								{
									signal: controller.signal,
								},
							)
								.then(
									(result) =>
										window.serakki.editorMcp.respondBoardCommandFn({
											id: request.id,
											result,
										}),
									(cause) =>
										window.serakki.editorMcp.respondBoardCommandFn({
											id: request.id,
											error:
												cause instanceof Error
													? cause.message
													: String(cause),
										}),
								)
								.finally(() => activeCommands.delete(request.id));
						})) ?? (() => undefined);
			const unsubscribeCancelFn =
				(typeof window === "undefined"
					? undefined
					: window.serakki?.editorMcp?.onBoardCommandCancelFn?.((id) =>
							activeCommands.get(id)?.abort(),
						)) ?? (() => undefined);
			return {
				owner,
				unsubscribeFn,
				unsubscribeCancelFn,
				activeCommands,
			};
		}),
		({ owner, unsubscribeFn, unsubscribeCancelFn, activeCommands }) =>
			Effect.sync(() => {
				unsubscribeFn();
				unsubscribeCancelFn();
				for (const command of activeCommands.values()) command.abort();
			}).pipe(
				Effect.andThen(owner.shutdownFx),
				Effect.ensuring(Atom.set(EditorBoardGameResourceOwnerAtom, undefined)),
			),
	),
).pipe(Layer.provide(RendererAtomRegistryLayer));

/**
 * One process-lifetime Effect root for renderer-process capabilities and shell programs.
 *
 * TODO(#397): Move this process-owned root to stable runtime APIs without duplicating
 * the renderer registry or game-resource service authority.
 */
export const RendererRuntime: ManagedRuntime.ManagedRuntime<
	| AtomRegistry.AtomRegistry
	| EditorBuildRepository
	| ProjectRepository
	| ProjectWriteAdmission
	| EditorUnsavedChanges
	| GameEngineResourceFx,
	never
> = ManagedRuntime.make(
	Layer.mergeAll(
		RendererAtomRegistryLayer,
		EditorRepositoriesLayer,
		EditorBoardGameLayer,
		EditorUnsavedChangesLayer,
		GameEngineResourceLayer({
			clearSaveFx: Effect.fn("RendererRuntime.clearSaveFx")((key: GameSaveStorage.Key) =>
				createElectronGameSaveStorageFx().pipe(
					Effect.flatMap((storage) => storage.clearFx(key)),
				),
			),
			createResourceFx: Effect.fn("RendererRuntime.createResourceFx")((packageId: string) =>
				acquireGameEngineResourceFx({
					createGameFx: (selectedPackageId) =>
						createGameFx({
							packageId: selectedPackageId,
							runRendererEffectFn: (effect) => RendererRuntime.runSync(effect),
						}),
					packageId,
				}),
			),
		}),
	),
);

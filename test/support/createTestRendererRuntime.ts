import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import {
	EditorBuildRepository,
	type EditorBuildRepositoryService,
} from "~/editor-build/service/EditorBuildRepository";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import * as Atom from "effect/reactivity/Atom";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import type { InstalledGameEngineResource } from "~/installed-game/type/Game";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createElectronEditorProjectHostFx } from "~/project-authoring/fx/createElectronEditorProjectHostFx";
import { EditorMcp, type EditorMcpService } from "~/authoring-mcp/service/EditorMcp";
import { createElectronEditorMcpFx } from "~/authoring-mcp/fx/createElectronEditorMcpFx";
import {
	EditorResourceFiles,
	type EditorResourceFilesService,
} from "~/resource-authoring/service/EditorResourceFiles";
import { createElectronEditorResourceFilesFx } from "~/resource-authoring/fx/createElectronEditorResourceFilesFx";
import {
	EditorBuildExport,
	type EditorBuildExportService,
} from "~/editor-build/service/EditorBuildExport";
import { createElectronEditorBuildExportFx } from "~/editor-build/fx/createElectronEditorBuildExportFx";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";

export interface TestRendererRuntimeProps {
	readonly editorBoardGameResource?: EditorBoardGameResource;
	readonly editorProjectHost?: EditorProjectHost.Service;
	readonly editorMcp?: EditorMcpService;
	readonly editorResourceFiles?: EditorResourceFilesService;
	readonly editorBuildExport?: EditorBuildExportService;
	readonly clearSaveFx?: Parameters<typeof GameEngineResourceLayer>[0]["clearSaveFx"];
	readonly createResourceFx: (
		packageId: string,
	) => Effect.Effect<InstalledGameEngineResource, unknown>;
	readonly editorBuildRepository?: EditorBuildRepositoryService;
	readonly editorProjectRepository?: ProjectRepositoryService;
}

const unavailableEditorProjectRepositoryFx = (operation: ProjectRepositoryOperation) =>
	Effect.fail(
		new ProjectRepositoryError({
			operation,
			message: "This test did not provide an editor project repository.",
		}),
	);

/** Fail-fast default for tests which do not exercise editor persistence. */
export const UnavailableEditorProjectRepository: ProjectRepositoryService = {
	...UnusedEditorProjectRepository,
	awaitIdleFx: Effect.void,
	createProjectFx: () => unavailableEditorProjectRepositoryFx("create-project"),
	listProjectsFx: unavailableEditorProjectRepositoryFx("list-projects"),
	readProjectFx: () => unavailableEditorProjectRepositoryFx("read-project"),
	optimizeResourcesFx: () => unavailableEditorProjectRepositoryFx("optimize-resources"),
	replaceConfigFx: () => unavailableEditorProjectRepositoryFx("replace-config"),
	replaceResourceFx: () => unavailableEditorProjectRepositoryFx("replace-resource"),
	deleteItemFx: () => unavailableEditorProjectRepositoryFx("delete-item"),
	upsertItemFx: () => unavailableEditorProjectRepositoryFx("upsert-item"),
};

const UnavailableEditorBuildRepository: EditorBuildRepositoryService = {
	buildProjectFx: () => Effect.die("This test did not provide an Editor Build repository."),
	saveBuildVersionFx: () => Effect.die("This test did not provide an Editor Build repository."),
};

/** Creates one isolated renderer runtime with fresh Atom and Game lifecycle authorities. */
export const createTestRendererRuntime = ({
	clearSaveFx = () => Effect.void,
	createResourceFx,
	editorProjectHost = Effect.runSync(
		createElectronEditorProjectHostFx(() => window.serakki.editor),
	),
	editorMcp = Effect.runSync(createElectronEditorMcpFx(() => window.serakki.editorMcp)),
	editorResourceFiles = Effect.runSync(createElectronEditorResourceFilesFx(() => window.serakki)),
	editorBuildExport = Effect.runSync(
		createElectronEditorBuildExportFx(() => window.serakki.editor),
	),
	editorBuildRepository = UnavailableEditorBuildRepository,
	editorProjectRepository = UnavailableEditorProjectRepository,
	editorBoardGameResource,
}: TestRendererRuntimeProps) => {
	const atomRegistry = AtomRegistry.make({
		scheduleTask,
	});
	const rendererRuntime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry),
			Layer.succeed(EditorBuildRepository, editorBuildRepository),
			Layer.succeed(EditorProjectHost, editorProjectHost),
			Layer.succeed(EditorMcp, editorMcp),
			Layer.succeed(EditorResourceFiles, editorResourceFiles),
			Layer.succeed(EditorBuildExport, editorBuildExport),
			Layer.succeed(ProjectRepository, editorProjectRepository),
			Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
			Layer.effect(
				EditorBoardGameResource,
				Effect.acquireRelease(
					editorBoardGameResource === undefined
						? createEditorBoardGameResourceFx()
						: Effect.succeed(editorBoardGameResource),
					(owner) => owner.shutdownFx,
				).pipe(Effect.tap((owner) => Atom.set(EditorBoardGameResourceOwnerAtom, owner))),
			).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry))),
			Layer.effect(
				EditorUnsavedChanges,
				createEditorUnsavedChangesOwnerFx().pipe(
					Effect.tap((owner) => Atom.set(EditorUnsavedChangesOwnerAtom, owner)),
				),
			).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry))),
			GameEngineResourceLayer({
				clearSaveFx,
				createResourceFx,
			}),
		),
	);
	return {
		atomRegistry,
		rendererRuntime,
	};
};

/** Creates and adopts one exact active Game through the public scoped service contract. */
export const adoptTestGameEngineResourceFx = Effect.fn("adoptTestGameEngineResourceFx")(
	(packageId: string) =>
		Effect.scoped(
			Effect.gen(function* () {
				const service = yield* GameEngineResourceFx;
				const lease = yield* service.acquireLeaseFx({
					packageId,
				});
				return yield* service.adoptLeaseFx(lease);
			}),
		),
);

import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";

const EditorUnsavedChangesLayer = Layer.effect(
	EditorUnsavedChanges,
	Effect.acquireRelease(
		createEditorUnsavedChangesOwnerFx().pipe(
			Effect.tap((owner) => Atom.set(EditorUnsavedChangesOwnerAtom, owner)),
		),
		() => Atom.set(EditorUnsavedChangesOwnerAtom, undefined),
	),
);

const EditorBoardGameLayer = Layer.effect(
	EditorBoardGameResource,
	Effect.acquireRelease(
		createEditorBoardGameResourceFx().pipe(
			Effect.tap((owner) => Atom.set(EditorBoardGameResourceOwnerAtom, owner)),
		),
		(owner) =>
			owner.shutdownFx.pipe(
				// Scope finalizers have no typed error channel; retain the entire fatal Cause as their defect.
				Effect.catchCause((cause) => Effect.die(cause)),
				Effect.ensuring(Atom.set(EditorBoardGameResourceOwnerAtom, undefined)),
			),
	),
);

/** One Editor authority with host-provided dependencies and registry-local UI projections. */
export const EditorSessionLayer = Layer.mergeAll(EditorUnsavedChangesLayer, EditorBoardGameLayer);
export const EditorLayer = Layer.mergeAll(
	Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
	EditorSessionLayer,
);

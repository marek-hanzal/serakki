import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";

/** Shares one admitted Image import command across the library and Project roles. */
export const importEditorImagesAtom = RendererRuntime.runSync(
	Effect.map(ProjectWriteAdmission, (admission) =>
		Atom.fn(
			({
				files,
				projectId,
			}: {
				readonly files: ReadonlyArray<File>;
				readonly projectId: string;
			}) =>
				importEditorResourcesFx({
					files,
					projectId,
					source: "files",
					type: "image",
				}).pipe(Effect.provideService(ProjectWriteAdmission, admission)),
		).pipe(Atom.withLabel("EditorImageImport"), Atom.setIdleTTL(0)),
	),
);

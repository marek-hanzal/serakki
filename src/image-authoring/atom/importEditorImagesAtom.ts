import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";

/** Shares one admitted Image import command across the library and Project roles. */
export const importEditorImagesAtom = RendererRuntime.runSync(
	Effect.map(
		Effect.all([
			ProjectWriteAdmission,
			EditorResourceFiles,
		]),
		([admission, resourceFiles]) =>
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
					}).pipe(
						Effect.provideService(ProjectWriteAdmission, admission),
						Effect.provideService(EditorResourceFiles, resourceFiles),
					),
			).pipe(Atom.withLabel("EditorImageImport"), Atom.setIdleTTL(0)),
	),
);

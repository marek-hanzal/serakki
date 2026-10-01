import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";

import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export namespace importEditorResourcesFx {
	export type Props =
		| {
				readonly file: File;
				readonly projectId: string;
				readonly source: "serapack";
				readonly type: ResourceTypeSchema.Type;
		  }
		| {
				readonly files: ReadonlyArray<File>;
				readonly projectId: string;
				readonly source: "files";
				readonly type: ResourceTypeSchema.Type;
		  };
}

/** Imports one semantic resource type by native path and publishes the resulting project. */
export const importEditorResourcesFx = Effect.fn("importEditorResourcesFx")(function* (
	props: importEditorResourcesFx.Props,
) {
	const files =
		props.source === "serapack"
			? [
					props.file,
				]
			: props.files;
	const admission = yield* ProjectWriteAdmission;
	return yield* admission.admitWriteFx(
		"upsert-resource",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const resourceFiles = Option.getOrUndefined(
					yield* Effect.serviceOption(EditorResourceFiles),
				);
				if (resourceFiles === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "upsert-resource",
							message: "Resource imports are unavailable in this Editor.",
						}),
					);
				const result = yield* resourceFiles.importResourcesFx({
					files,
					projectId: props.projectId,
					source: props.source,
					type: props.type,
				});
				yield* publishEditorProjectFx(props.projectId, {
					project: result.project,
				});
				return result;
			}),
		),
	);
});

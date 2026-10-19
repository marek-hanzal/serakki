import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";

import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceImportLimit } from "~/resource-authoring/constant/ResourceImportLimit";
import { prepareEditorAudioFilesFx } from "~/audio-authoring/fx/prepareEditorAudioFilesFx";

export namespace importEditorResourcesFx {
	export interface Props {
		readonly files: ReadonlyArray<File>;
		readonly projectId: string;
		readonly type: ResourceTypeSchema.Type;
	}
}

/** Uploads one semantic resource type and publishes the resulting project. */
export const importEditorResourcesFx = Effect.fn("importEditorResourcesFx")(function* (
	props: importEditorResourcesFx.Props,
) {
	if (props.files.length > ResourceImportLimit)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "upsert-resource",
				message: `Select at most ${ResourceImportLimit} files to import.`,
			}),
		);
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
				const files = yield* props.type === "music" || props.type === "sfx"
					? prepareEditorAudioFilesFx(props.files).pipe(
							Effect.mapError(
								(cause) =>
									new ProjectRepositoryError({
										operation: "upsert-resource",
										message: cause.message,
										cause,
									}),
							),
						)
					: Effect.succeed(props.files);
				const result = yield* resourceFiles.importResourcesFx({
					files,
					projectId: props.projectId,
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

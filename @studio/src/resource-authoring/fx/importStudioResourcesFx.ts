import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { Effect, Option } from "effect";
import { match, P } from "ts-pattern";

import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceImportLimit } from "~studio/resource-authoring/constant/ResourceImportLimit";
import { prepareStudioAudioFilesFx } from "~studio/audio-authoring/fx/prepareStudioAudioFilesFx";

export namespace importStudioResourcesFx {
	export interface Props {
		readonly files: ReadonlyArray<File>;
		readonly projectId: string;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
	}
}

/** Uploads one semantic resource type and publishes the resulting project. */
export const importStudioResourcesFx = Effect.fn("importStudioResourcesFx")(function* (
	props: importStudioResourcesFx.Props,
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
					yield* Effect.serviceOption(StudioResourceFiles),
				);
				if (resourceFiles === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "upsert-resource",
							message: "Resource imports are unavailable in this Studio.",
						}),
					);
				const files = yield* match(props.type)
					.with(P.union("music", "sfx"), () =>
						prepareStudioAudioFilesFx(props.files).pipe(
							Effect.mapError(
								(cause) =>
									new ProjectRepositoryError({
										operation: "upsert-resource",
										message: cause.message,
										cause,
									}),
							),
						),
					)
					.otherwise(() => Effect.succeed(props.files));
				const result = yield* resourceFiles.importResourcesFx({
					files,
					projectId: props.projectId,
					type: props.type,
				});
				yield* publishStudioProjectFx(props.projectId, {
					project: result.project,
				});
				return result;
			}),
		),
	);
});

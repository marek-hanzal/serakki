import { Effect, Option } from "effect";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";

import { publishStudioProjectFx } from "~studio/authoring-session/fx/publishStudioProjectFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";

export namespace editStudioVisualFx {
	export interface Props {
		readonly expectedRevision: number;
		readonly file: File;
		readonly projectId: string;
		readonly resourceUid: number;
		readonly title: string;
		readonly type: "artwork" | "image";
	}
}

/**
 * Replaces one Artwork or Image body and title as one canonical revision; the repository owns the
 * revision, identity and title checks.
 */
export const editStudioVisualFx = Effect.fn("editStudioVisualFx")(function* (
	props: editStudioVisualFx.Props,
) {
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"replace-resource",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const files = Option.getOrUndefined(
					yield* Effect.serviceOption(StudioResourceFiles),
				);
				if (files === undefined)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "replace-resource",
							message: "Replacing resource files is unavailable in this Studio.",
						}),
					);
				const saved = yield* files.replaceResourceFx(props);
				yield* publishStudioProjectFx(props.projectId, {
					project: saved,
				});
				return saved;
			}),
		),
	);
});

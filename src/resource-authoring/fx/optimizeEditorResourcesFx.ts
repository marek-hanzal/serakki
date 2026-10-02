import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { Effect, Option } from "effect";

import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";

interface OptimizeEditorResourcesProps {
	readonly expectedRevision: number;
	readonly onProgressFn?: EditorResourceOptimization.OptimizeResourcesProps["onProgressFn"];
	readonly projectId: string;
	readonly resourceUids: EditorResourceOptimization.OptimizeResourcesProps["resourceUids"];
	readonly type: EditorResourceOptimization.OptimizeResourcesProps["type"];
}

/** Trims silent edges of selected authored SFX and publishes the resulting canonical project. */
export const optimizeEditorResourcesFx = Effect.fn("optimizeEditorResourcesFx")(function* (
	props: OptimizeEditorResourcesProps,
) {
	const optimizer = Option.getOrUndefined(
		yield* Effect.serviceOption(EditorResourceOptimization),
	);
	if (optimizer === undefined)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "optimize-resources",
				message: "Resource optimization is unavailable in this Editor.",
			}),
		);
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"optimize-resources",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const result = yield* optimizer.optimizeResourcesFx(props);
				yield* publishEditorProjectFx(props.projectId, {
					project: result.project,
				});
				return result;
			}),
		),
	);
});

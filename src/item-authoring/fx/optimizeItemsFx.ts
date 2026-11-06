import { Effect } from "effect";
import { publishStudioProjectFx } from "~/authoring-session/fx/publishStudioProjectFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { optimizeItemFn } from "~/item-authoring/fn/optimizeItemFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { readTranslatedLineUidsFn } from "~/pack-translation/fn/readTranslatedLineUidsFn";

/** The whole catalogue simplifies in one revision; accepted publication survives route retirement. */
export const optimizeItemsFx = Effect.fn("optimizeItemsFx")(function* ({
	project,
}: {
	readonly project: ProjectPayloadSchema.Type;
}) {
	const repository = yield* ProjectRepository;
	const admission = yield* ProjectWriteAdmission;
	yield* Effect.yieldNow;
	return yield* admission.admitWriteFx(
		"replace-config",
		Effect.uninterruptible(
			Effect.gen(function* () {
				const items = new Map(project.config.itemById);
				const translatedLineUids = readTranslatedLineUidsFn(project.config.translations);
				let count = 0;
				for (const [uid, item] of project.config.itemById) {
					const optimized = optimizeItemFn(item, translatedLineUids);
					if (optimized === item) continue;
					items.set(uid, optimized);
					count += 1;
				}
				if (count === 0) return count;
				const commit = yield* repository.replaceConfigFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: serializeGameConfigFn({
						...project.config,
						itemById: items,
					}),
				});
				yield* publishStudioProjectFx(project.projectId, {
					commit,
				});
				return count;
			}),
		),
	);
});

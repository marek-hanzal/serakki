import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import { forceDeleteFx } from "~studio/item-authoring/fx/forceDeleteFx";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";

export const readItemDeleteImpactFx = Effect.fn("readItemDeleteImpactFx")(function* (
	project: ProjectPayloadSchema.Type,
	itemUid: number,
) {
	const item = project.config.itemById.get(itemUid);
	if (item === undefined)
		return yield* Effect.fail(
			new Error(`Item ${readSingleLineValueFn(itemUid)} does not exist.`),
		);
	const blockers = readDeleteBlockersFn({
		config: project.config,
		itemUid,
	});
	const cleanup = yield* forceDeleteFx({
		config: project.config,
		itemUid,
	}).pipe(
		Effect.map(({ impact }) => ({
			impact,
			forceDeleteError: undefined,
		})),
		Effect.catchTag("StudioProjectRepositoryError", ({ message }) =>
			Effect.succeed({
				impact: null,
				forceDeleteError: message,
			}),
		),
	);
	return {
		blockers,
		...cleanup,
		item,
	};
});

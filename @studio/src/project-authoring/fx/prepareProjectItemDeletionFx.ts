import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { forceDeleteFx } from "~studio/item-authoring/fx/forceDeleteFx";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";

export namespace prepareProjectItemDeletionFx {
	export interface Props {
		readonly config: GameConfig;
		readonly itemUid: number;
		readonly force: boolean;
	}
}

/** Resolve the authored Item UID and its references before producing one deletion candidate. */
export const prepareProjectItemDeletionFx = Effect.fn("prepareProjectItemDeletionFx")(function* ({
	config,
	itemUid,
	force,
}: prepareProjectItemDeletionFx.Props) {
	const entry = Array.from(config.itemById.entries()).find(([, item]) => item.uid === itemUid);
	if (entry === undefined)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "delete-item",
				message: `Item UID ${itemUid} does not exist.`,
			}),
		);
	const blockers = readDeleteBlockersFn({
		config,
		itemUid,
	});
	if (blockers.length > 0 && !force)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "delete-item",
				message: `Item ${itemUid} is still referenced in ${blockers.length} ${blockers.length === 1 ? "place" : "places"}.`,
			}),
		);
	const candidate = force
		? (yield* forceDeleteFx({
				config,
				itemUid,
			})).config
		: prepareGameConfigFn(
				GameConfigSchema.parse({
					...serializeGameConfigFn(config),
					items: Object.fromEntries(
						Array.from(config.itemById.entries()).filter(([uid]) => uid !== itemUid),
					),
				}),
			);
	yield* assertConditionReferencesFx(candidate, "delete-item");
	return candidate;
});

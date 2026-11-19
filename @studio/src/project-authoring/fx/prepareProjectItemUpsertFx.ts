import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertSpaceReferencesFx } from "~studio/project-authoring/fx/assertSpaceReferencesFx";
import { assertPlaylistReferencesFx } from "~studio/project-authoring/fx/assertPlaylistReferencesFx";
import { assertOutcomePositionsFx } from "~studio/project-authoring/fx/assertOutcomePositionsFx";
import { assertUniqueLineUidsFx } from "~studio/project-authoring/fx/assertUniqueLineUidsFx";
import { assertProjectResourceReferencesFx } from "~studio/project-authoring/fx/assertProjectResourceReferencesFx";
import { assertMaterialReferencesFx } from "~studio/project-authoring/fx/assertMaterialReferencesFx";
import { assertConditionReferencesFx } from "~studio/project-authoring/fx/assertConditionReferencesFx";

/** Compose the core's detached Item with admitted peers, then recheck cross-definition invariants. */
export const prepareProjectItemUpsertFx = Effect.fn("prepareProjectItemUpsertFx")(function* (
	project: ProjectPayloadSchema.Type,
	item: ItemSchema.Type,
) {
	const previous = project.config;
	const items = new Map(previous.itemById);
	items.set(item.uid, item);
	const config: GameConfig = {
		...previous,
		itemById: items,
	};
	yield* assertSpaceReferencesFx(config, previous, "upsert-item");
	yield* assertPlaylistReferencesFx(config, previous, "upsert-item");
	yield* assertMaterialReferencesFx(config, "upsert-item");
	yield* assertConditionReferencesFx(config, "upsert-item");
	yield* assertOutcomePositionsFx(config, previous, "upsert-item");
	yield* assertUniqueLineUidsFx(config, "upsert-item");
	yield* assertProjectResourceReferencesFx(config, project, "upsert-item");
	return config;
});

import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertSpaceReferencesFx } from "~/project-authoring/fx/assertSpaceReferencesFx";
import { assertPlaylistReferencesFx } from "~/project-authoring/fx/assertPlaylistReferencesFx";
import { assertOutcomePositionsFx } from "~/project-authoring/fx/assertOutcomePositionsFx";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import { assertProjectResourceReferencesFx } from "~/project-authoring/fx/assertProjectResourceReferencesFx";
import { assertMaterialReferencesFx } from "~/project-authoring/fx/assertMaterialReferencesFx";
import { assertConditionReferencesFx } from "~/project-authoring/fx/assertConditionReferencesFx";

/** Compose the core's detached Item with admitted peers, then recheck cross-definition invariants. */
export const prepareProjectItemUpsertFx = Effect.fn("prepareProjectItemUpsertFx")(function* (
	project: ProjectPayloadSchema.Type,
	item: ItemSchema.Type,
) {
	const previous = project.config;
	const items = {
		...Object.fromEntries(previous.itemById),
		[item.uid]: item,
	};
	// Canonical record parsing omits this key; keep the prepared catalog round-trippable.
	delete items.__proto__;
	const config: GameConfig = {
		...previous,
		itemById: new Map(Object.entries(items)),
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

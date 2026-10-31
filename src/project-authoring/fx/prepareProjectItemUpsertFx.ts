import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertSpaceReferencesFx } from "~/project-authoring/fx/assertSpaceReferencesFx";
import { assertPlaylistReferencesFx } from "~/project-authoring/fx/assertPlaylistReferencesFx";
import { assertOutcomePositionsFx } from "~/project-authoring/fx/assertOutcomePositionsFx";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import { assertProjectResourceReferencesFx } from "~/project-authoring/fx/assertProjectResourceReferencesFx";
import { assertMaterialReferencesFx } from "~/project-authoring/fx/assertMaterialReferencesFx";
import { assertConditionReferencesFx } from "~/project-authoring/fx/assertConditionReferencesFx";

/** Compose an Item edit, then admit its references and project-wide Line identities. */
export const prepareProjectItemUpsertFx = Effect.fn("prepareProjectItemUpsertFx")(function* (
	project: ProjectPayloadSchema.Type,
	item: ItemSchema.Type,
) {
	const previous = project.config;
	const { itemById, ...fields } = previous;
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...fields,
			items: {
				...Object.fromEntries(itemById),
				[item.uid]: item,
			},
		}),
	);
	yield* assertSpaceReferencesFx(config, previous, "upsert-item");
	yield* assertPlaylistReferencesFx(config, previous, "upsert-item");
	yield* assertMaterialReferencesFx(config, "upsert-item");
	yield* assertConditionReferencesFx(config, "upsert-item");
	yield* assertOutcomePositionsFx(config, previous, "upsert-item");
	yield* assertUniqueLineUidsFx(config, "upsert-item");
	yield* assertProjectResourceReferencesFx(config, project, "upsert-item");
	return config;
});

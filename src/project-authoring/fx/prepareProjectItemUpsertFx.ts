import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { Project } from "~/project-authoring/type/Project";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertTemplateReferencesFx } from "~/project-authoring/fx/assertTemplateReferencesFx";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import { assertProjectResourceReferencesFx } from "~/project-authoring/fx/assertProjectResourceReferencesFx";

/** Compose an Item edit, then admit its references and project-wide Line identities. */
export const prepareProjectItemUpsertFx = Effect.fn("prepareProjectItemUpsertFx")(function* (
	project: Project,
	item: ItemSchema.Type,
) {
	const previous = project.config;
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...serializeGameConfigFn(previous),
			items: {
				...Object.fromEntries(previous.itemById),
				[item.uid]: item,
			},
		}),
	);
	yield* assertTemplateReferencesFx(config, previous, "upsert-item");
	yield* assertUniqueLineUidsFx(config, "upsert-item");
	yield* assertProjectResourceReferencesFx(config, project, "upsert-item");
	return config;
});

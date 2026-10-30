import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readItemSpaceReferencesFn } from "~/game-config-validation/fn/readItemSpaceReferencesFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Item-local paths shared by form feedback and repository write admission. */
export const readSpaceReferenceIssuesFn = (
	item: ItemSchema.Type,
	spaces: ReadonlyArray<SpaceSchema.Type> = [],
): readonly readItemSpaceReferencesFn.Reference[] =>
	readItemSpaceReferencesFn(item).filter(
		({ spaceUid }) => !spaces.some(({ uid }) => uid === spaceUid),
	);

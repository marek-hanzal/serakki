import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readAuthoredSpaceReferencesFn } from "~/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Item-local paths shared by form feedback and repository write admission. */
export const readSpaceReferenceIssuesFn = (
	item: ItemSchema.Type,
	spaces: ReadonlyArray<SpaceSchema.Type> = [],
): readonly readAuthoredSpaceReferencesFn.Reference[] =>
	readAuthoredSpaceReferencesFn(item).filter(
		({ spaceUid }) => !spaces.some(({ uid }) => uid === spaceUid),
	);

import type { z } from "zod";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import type { SpaceInstanceSchema } from "~/space/schema/SpaceInstanceSchema";

/** The canonical row owns identity; a creating address never derives or reissues it. */
export const readSpaceInstanceIdFn = ({
	spaceUid,
	ownerItemId = 0,
	spaces,
}: {
	readonly spaceUid: IdSchema.Type;
	readonly ownerItemId?: RuntimeIdSchema.Type | 0;
	readonly spaces: readonly z.infer<typeof SpaceInstanceSchema>[];
}): RuntimeIdSchema.Type | undefined =>
	spaces.find((row) => row.ownerId === ownerItemId && row.creatingDef === spaceUid)?.id;

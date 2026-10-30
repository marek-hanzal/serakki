import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Instance identity survives a rebuild from another definition; owner identity never recycles. */
export const readSpaceInstanceIdFn = ({
	spaceUid,
	ownerItemId,
}: {
	readonly spaceUid: IdSchema.Type;
	readonly ownerItemId?: IdSchema.Type;
}): IdSchema.Type =>
	JSON.stringify(
		ownerItemId === undefined
			? [
					"global",
					spaceUid,
				]
			: [
					"inventory",
					ownerItemId,
					spaceUid,
				],
	);

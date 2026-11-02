import { match, P } from "ts-pattern";

/** Local logic UIDs require their exact authored owner and its entity namespace. */
export const readGraphLogicIdFn = ({
	kind,
	uid,
	...owner
}: {
	readonly kind: "ruleset" | "condition" | "influence" | "counter" | "move";
	readonly uid: string;
} & (
	| {
			readonly ownerItemUid: string;
	  }
	| {
			readonly ownerSpaceUid: string;
	  }
)): string =>
	`${kind}:${JSON.stringify(
		match(owner)
			.with(
				{
					ownerSpaceUid: P.string,
				},
				({ ownerSpaceUid }) => [
					"space",
					ownerSpaceUid,
					uid,
				],
			)
			.with(
				{
					ownerItemUid: P.string,
				},
				({ ownerItemUid }) => [
					ownerItemUid,
					uid,
				],
			)
			.exhaustive(),
	)}`;

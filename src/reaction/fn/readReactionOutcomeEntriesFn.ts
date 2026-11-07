import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

type Action<Outcomes> = Pick<ReactionSchema.Type, "uid" | "title" | "conditionUid"> &
	(
		| {
				readonly type?: never;
		  }
		| (Pick<DirectOutcomeSequenceSchema.Type, "type" | "available"> & {
				readonly outcome: Outcomes;
		  })
	);

/** A direct sequence belongs to the Reaction itself, at the same source as its trigger. */
export const readReactionOutcomeEntriesFn = <Outcomes>(owner: {
	readonly reactions?: readonly Action<Outcomes>[];
}) =>
	(owner.reactions ?? []).flatMap((reaction, index) =>
		reaction.type === "sequence"
			? [
					{
						outcome: reaction,
						path: [
							"reactions",
							index,
						] satisfies Array<string | number>,
					},
				]
			: [],
	);

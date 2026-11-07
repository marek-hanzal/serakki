import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

type Action = {
	readonly type?: OutcomePlanSchema.Type["type"];
};
type Direct = {
	readonly type: OutcomePlanSchema.Type["type"];
};
const isDirectFn = <Reaction extends Action>(
	reaction: Reaction,
): reaction is Extract<Reaction, Direct> => reaction.type !== undefined;

/** Direct Outcomes belong to the Reaction itself; incomplete drafts have no plan to enumerate. */
export const readReactionOutcomeEntriesFn = <Reaction extends Action>(owner: {
	readonly reactions?: readonly Reaction[];
}) =>
	(owner.reactions ?? []).flatMap((reaction, index) =>
		isDirectFn(reaction)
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

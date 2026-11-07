import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

type Rule<Plan> = Pick<InteractionSchema.Type, "uid" | "on" | "selector" | "available"> & {
	readonly dragged?: Plan;
	readonly receiver?: Plan;
};

/** Keeps each participant's direct plan at its exact authored path. */
export const readInteractionOutcomeEntriesFn = <Plan>(owner: {
	readonly interactions?: readonly Rule<Plan>[];
}) =>
	(owner.interactions ?? []).flatMap((interaction, index) =>
		(
			[
				"dragged",
				"receiver",
			] as const
		).flatMap((branch) => {
			const outcome = interaction[branch];
			return outcome === undefined
				? []
				: [
						{
							interaction,
							branch,
							outcome,
							path: [
								"interactions",
								index,
								branch,
							],
						},
					];
		}),
	);

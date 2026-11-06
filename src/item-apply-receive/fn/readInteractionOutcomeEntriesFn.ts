import { match } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";

type Sequence<Outcomes> = Pick<DirectOutcomeSequenceSchema.Type, "type" | "available"> & {
	readonly outcome: Outcomes;
};

type Rule<Outcomes> = Pick<InteractionSchema.Type, "uid" | "on" | "selector" | "available"> & {
	readonly dragged?: readonly unknown[] | Sequence<Outcomes>;
	readonly receiver?: readonly unknown[] | Sequence<Outcomes>;
};

/** Keeps direct Outcomes at the selected participant, with their exact authored path. */
export const readInteractionOutcomeEntriesFn = <Outcomes>(owner: {
	readonly interactions?: readonly Rule<Outcomes>[];
}) =>
	(owner.interactions ?? []).flatMap((interaction, index) =>
		(
			[
				"dragged",
				"receiver",
			] as const
		).flatMap((branch) =>
			match(interaction[branch])
				.with(
					{
						type: "sequence",
					},
					(outcome) => [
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
					],
				)
				.otherwise(() => []),
		),
	);

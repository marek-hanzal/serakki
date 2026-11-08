import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

/** The author's branch has a local namespace; its counterparty requires an explicit Item. */
export const canUseInteractionCountersFn = ({
	interaction,
	branch,
}: {
	readonly interaction: Pick<InteractionSchema.Type, "on" | "selector">;
	readonly branch: InteractionSchema.Participant;
}): boolean =>
	interaction.selector.type === "item" ||
	(interaction.on === "apply" ? branch === "dragged" : branch === "receiver");

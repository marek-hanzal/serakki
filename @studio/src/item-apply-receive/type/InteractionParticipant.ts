import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

/** The Interaction branch an authoring surface addresses; each branch owns its own Self and direct Outcomes. */
export type InteractionParticipant = keyof Pick<InteractionSchema.Type, "dragged" | "receiver">;

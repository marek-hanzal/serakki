import { TemplateOutcomeSchema } from "./TemplateOutcomeSchema";
import { z } from "zod";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
export const OutcomeSchema = z
	.discriminatedUnion("type", [
		ItemOutcomeSchema,
		MoveOutcomeSchema,
		SpaceOutcomeSchema,
		TemplateOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description: "One authored item, move, space or template outcome.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}

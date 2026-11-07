import { z } from "zod";

import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { QuerySchema } from "~/item-query/schema/QuerySchema";

import { TypeSchema } from "./TypeSchema";
import { ModeSchema } from "./ModeSchema";

/**
 * A material Line Input that requires matching Item instances.
 *
 * Production `consume` permanently removes each selected identity and its owned
 * state at start; `reserve` retains the same live instance through work and
 * relocates it after completion. Quantity
 * aggregates every item matched by the selector.
 * Immediate consumers select available Board materials directly; Consume spends
 * them in the atomic attempt and Reserve checks presence without relocation.
 */
export const MaterialSchema = z
	.object({
		/**
		 * Identifies a Line Input that consumes or reserves matching Item instances.
		 */
		type: TypeSchema.extract([
			"Materials",
		]).describe("Identifies a Line Input that consumes or reserves matching Item instances."),
		/**
		 * Canonical item accepted by this input.
		 */
		query: QuerySchema.describe(
			"The Item selector and search area. Production uses both for automatic delivery and only the selector for manual delivery. Immediate Lines select available Board Items directly.",
		),
		/**
		 * Whether this input is consumed or temporarily reserved by the line.
		 *
		 * A reserved input retains the same live instance in reserved scope and uses
		 * canonical existing-item placement when work completes. A consumed input
		 * permanently destroys the identity and its owned state at Job start.
		 * Removing a reservation aborts its active Job; spent Consume is no dependency.
		 */
		mode: ModeSchema.default(ModeSchema.enum.Consume).describe(
			"Consume permanently removes the selected Items and their owned state when the Line starts. Production Reserve holds the selected Items during work and returns surviving reservations on completion or cancellation. Immediate Reserve checks presence and leaves them in place. Defaults to consume.",
		),
		/**
		 * Exact positive total amount required by this input.
		 *
		 * The amount aggregates every material item that matches this selector.
		 */
		quantity: PositiveIntegerSchema.describe(
			"Exact positive number of matching material items required for one run and accepted by its input slot.",
		),
	})
	.strict()
	.meta({
		id: "input.MaterialSchema",
		description: "A material Line Input that requires matching Item instances.",
	});

export type MaterialSchema = typeof MaterialSchema;

export namespace MaterialSchema {
	export type Type = z.infer<MaterialSchema>;
}

import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

import { LocationScopeEnumSchema } from "./LocationScopeEnumSchema";
/**
 * One material item currently buffered by a concrete owner line input.
 */
export const InputLocationSchema = z
	.object({
		/**
		 * Identifies this location as one line-owned input buffer.
		 */
		scope: LocationScopeEnumSchema.extract([
			"Input",
		]),
		/**
		 * Runtime identity of the item that owns the input buffer.
		 */
		ownerItemId: IdSchema.describe("The runtime item that owns this input buffer."),
		/**
		 * Stable UID of the owner product line.
		 */
		executionUid: IdSchema.describe("The stable UID of the owner product line."),
		/**
		 * Zero-based position of this material input inside the product line.
		 */
		inputIndex: NonNegativeIntegerSchema.describe(
			"The zero-based position of this material input inside the product line.",
		),
	})
	.strict()
	.meta({
		id: "InputLocationSchema",
		description: "One material item buffered by a concrete owner line input.",
	});

export type InputLocationSchema = typeof InputLocationSchema;

export namespace InputLocationSchema {
	export type Type = z.infer<InputLocationSchema>;
}

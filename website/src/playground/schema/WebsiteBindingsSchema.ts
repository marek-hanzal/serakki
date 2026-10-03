import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

const lineBindingSchema = z
	.object({
		boardUid: IdSchema,
		itemUid: IdSchema,
		onStartLineUid: IdSchema.optional(),
	})
	.strict();

/** The web project authors page roles in Introduction; only the website interprets them. */
export const WebsiteBindingsSchema = z
	.object({
		images: z.record(
			z.enum([
				"agent-quill",
				"agent-gear",
				"world-amethyst-cow",
				"world-amethyst",
				"world-base-camp",
				"world-beagle",
				"world-bear-chased-by-bees",
				"world-bear",
				"world-beehive",
				"world-bio-waste",
				"world-british-shorthair-shorn",
				"world-british-shorthair",
				"world-chicken",
				"animal-corrupted",
				"world-cow",
				"world-dirty-pig",
				"world-faith-cow",
				"world-fighting-british-shorthairs",
				"world-flying-pig",
				"world-forest-portal",
				"world-industrial-portal",
				"world-gem-mine",
				"world-ghost",
				"world-golden-goose",
				"world-goose",
				"world-homeland-portal",
				"world-house",
				"world-jack-o-lantern",
				"world-lantern",
				"world-lit-base-camp",
				"world-lit-carved-pumpkin",
				"world-mining-portal",
				"world-pickaxe",
				"world-pig",
				"world-puppy-with-fawn",
				"world-sheep",
				"world-shorn-sheep",
				"world-sunflowers",
				"animal",
				"world-tree",
				"world-well-fed-beagle",
				"world-well-fed-wolf",
				"world-wolf",
				"world-workshop-portal",
				"forest-portal",
				"base-camp",
				"cow",
				"hero",
				"marek",
			]),
			IdSchema,
		),
		discoveries: z.array(IdSchema),
		boards: z.partialRecord(
			z.enum([
				"home-01",
				"home-02",
				"home-03",
				"home-04",
				"gameplay",
				"editor",
			]),
			IdSchema,
		),
		lines: z.partialRecord(
			z.enum([
				"home",
			]),
			lineBindingSchema,
		),
	})
	.strict();

export type WebsiteBindingsSchema = typeof WebsiteBindingsSchema;
export namespace WebsiteBindingsSchema {
	export type Type = z.infer<WebsiteBindingsSchema>;
}

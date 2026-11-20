import { z } from "zod";

const location = z.object({
	space: z.number(),
	position: z.object({
		x: z.number(),
		y: z.number(),
	}),
});

/** The canonical checkpoint fields scripts read to choose their next intent. */
export const ParityStateSchema = z.object({
	state: z.object({
		currentSpace: z.number(),
		spaces: z.array(
			z.object({
				id: z.number(),
				ownerId: z.number(),
				creatingDef: z.number(),
				activeDef: z.number(),
			}),
		),
		items: z.array(
			z.object({
				id: z.number(),
				itemUid: z.number(),
				revision: z.number(),
				location,
			}),
		),
		jobs: z.array(
			z.object({
				id: z.number(),
				ownerItemId: z.number(),
			}),
		),
	}),
});
export type ParityStateSchema = typeof ParityStateSchema;
export namespace ParityStateSchema {
	export type Type = z.infer<ParityStateSchema>;
}

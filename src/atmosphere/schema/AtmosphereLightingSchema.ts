import { z } from "zod";
import { AtmosphereTimelineFrameSchema } from "~/atmosphere/schema/AtmosphereTimelineFrameSchema";

/** An empty timeline supplies no ambient light; one frame supplies a constant appearance. */
export const AtmosphereLightingSchema = z
	.object({
		shadowCapacity: z
			.number()
			.min(0.05)
			.max(64)
			.describe(
				"Light needed to fill shadows. Higher values retain shadows under stronger illumination.",
			),
		backgroundPeriod: z
			.number()
			.min(0)
			.max(240)
			.optional()
			.describe(
				"Shared horizontal Background drift period in game hours per Material repeat. Omission or 0 disables drift; 24 moves one tile per game day.",
			),
		frames: z
			.array(AtmosphereTimelineFrameSchema)
			.describe(
				"Daily points in ascending time order. Each blend must fit between the preceding point and its target, including across midnight.",
			),
	})
	.strict()
	.superRefine(({ frames }, context) => {
		const pointUids = new Set<string>();
		for (const [index, point] of frames.entries()) {
			if (pointUids.has(point.uid))
				context.addIssue({
					code: "custom",
					path: [
						"frames",
						index,
						"uid",
					],
					message: "Point UIDs must be unique within an Atmosphere.",
				});
			pointUids.add(point.uid);
			const preceding = frames.at(index - 1);
			if (preceding === undefined || frames.length === 1) continue;
			if (index > 0 && point.time <= preceding.time) {
				context.addIssue({
					code: "custom",
					path: [
						"frames",
						index,
						"time",
					],
					message: "Timeline times must be unique and ascending.",
				});
				continue;
			}
			const gap = point.time - preceding.time + (index === 0 ? 1440 : 0);
			if (Math.round(point.blend.duration * 10000) > Math.round(gap * 10000))
				context.addIssue({
					code: "custom",
					path: [
						"frames",
						index,
						"blend",
						"duration",
					],
					message: "The blend must fit between this point and the preceding point.",
				});
		}
	})
	.meta({
		id: "AtmosphereLightingSchema",
	});

export type AtmosphereLightingSchema = typeof AtmosphereLightingSchema;
export namespace AtmosphereLightingSchema {
	export type Type = z.infer<AtmosphereLightingSchema>;
}

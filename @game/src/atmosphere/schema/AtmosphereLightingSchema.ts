import { GameClock } from "~/game-time/constant/GameClock";
import { z } from "zod";
import { AtmospherePhaseSchema } from "~/atmosphere/schema/AtmospherePhaseSchema";

/** An empty timeline supplies no ambient light; one phase supplies a constant appearance. */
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
		phases: z
			.array(AtmospherePhaseSchema)
			.describe(
				"Daily phases in ascending time order. Each blend must fit between the preceding phase and its target, including across midnight.",
			),
	})
	.strict()
	.superRefine(({ phases }, context) => {
		const phaseUids = new Set<number>();
		for (const [index, phase] of phases.entries()) {
			if (phaseUids.has(phase.uid))
				context.addIssue({
					code: "custom",
					path: [
						"phases",
						index,
						"uid",
					],
					message: "Phase UIDs must be unique within an Atmosphere.",
				});
			phaseUids.add(phase.uid);
			const preceding = phases.at(index - 1);
			if (preceding === undefined || phases.length === 1) continue;
			if (index > 0 && phase.timeOfDayMs <= preceding.timeOfDayMs) {
				context.addIssue({
					code: "custom",
					path: [
						"phases",
						index,
						"timeOfDayMs",
					],
					message: "Timeline times must be unique and ascending.",
				});
				continue;
			}
			const gapMs =
				phase.timeOfDayMs - preceding.timeOfDayMs + (index === 0 ? GameClock.DayMs : 0);
			if (Math.round(phase.blend.duration * GameClock.MinuteMs) > gapMs)
				context.addIssue({
					code: "custom",
					path: [
						"phases",
						index,
						"blend",
						"duration",
					],
					message: "The blend must fit between this phase and the preceding phase.",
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

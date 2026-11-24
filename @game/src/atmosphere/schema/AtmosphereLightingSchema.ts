import { GameClock } from "~/game-time/constant/GameClock";
import { z } from "zod";
import { MaxBackgroundPeriodMs } from "~/atmosphere/constant/MaxBackgroundPeriodMs";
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
		backgroundPeriodMs: z
			.int()
			.nonnegative()
			.max(MaxBackgroundPeriodMs)
			.optional()
			.describe(
				"Horizontal Background drift period per Material repeat; omission or 0 stops the drift, Pause and Speed up follow game time, and camera parallax stays active.",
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
			if (phase.blend.durationMs > gapMs)
				context.addIssue({
					code: "custom",
					path: [
						"phases",
						index,
						"blend",
						"durationMs",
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

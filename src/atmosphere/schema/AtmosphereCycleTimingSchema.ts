import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

const phase = z
	.object({
		time: GameTimeSchema,
		duration: GameTimeSchema.positive(),
	})
	.strict();

/** Authored phase windows in game minutes, ordered around one circular day. */
export const AtmosphereCycleTimingSchema = z
	.object({
		midnight: phase,
		dawn: phase,
		noon: phase,
		dusk: phase,
	})
	.strict()
	.superRefine((timing, context) => {
		const phases = [
			timing.midnight,
			timing.dawn,
			timing.noon,
			timing.dusk,
		];
		const spans = phases.map(
			(entry, index) =>
				(Math.round(phases[(index + 1) % phases.length]!.time * 10000) -
					Math.round(entry.time * 10000) +
					14400000) %
				14400000,
		);
		if (
			spans.reduce((total, span) => total + span, 0) !== 14400000 ||
			phases.some((entry, index) => Math.round(entry.duration * 10000) >= spans[index]!)
		) {
			context.addIssue({
				code: "custom",
				message:
					"Phases must follow midnight, dawn, noon, dusk around one day, with each phase ending before the next starts.",
			});
		}
	})
	.meta({
		id: "AtmosphereCycleTimingSchema",
		description:
			"Each time and duration uses game minutes. Windows follow midnight, dawn, noon, dusk, may cross 00:00 and must leave a gap before the next phase.",
	});

export type AtmosphereCycleTimingSchema = typeof AtmosphereCycleTimingSchema;
export namespace AtmosphereCycleTimingSchema {
	export type Type = z.infer<AtmosphereCycleTimingSchema>;
}

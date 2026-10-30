import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

const phase = z
	.object({
		time: GameTimeSchema,
		duration: GameTimeSchema.positive(),
		width: z
			.number()
			.min(0.05)
			.max(1)
			.describe(
				"Width of this phase's peak band relative to the Board; 1 spans the whole Board. The complete passage stays within the phase duration.",
			),
	})
	.strict();

/** Authored windows and independent Board-relative band widths, ordered around one circular day. */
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
			"Each time and duration uses game minutes; width independently sizes the phase's travelling peak band relative to the Board. Windows follow midnight, dawn, noon, dusk, may cross 00:00 and must leave a gap before the next phase.",
	});

export type AtmosphereCycleTimingSchema = typeof AtmosphereCycleTimingSchema;
export namespace AtmosphereCycleTimingSchema {
	export type Type = z.infer<AtmosphereCycleTimingSchema>;
}

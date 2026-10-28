import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { GameTimePeriodEnumSchema } from "~/game-time/schema/GameTimePeriodEnumSchema";
import { GameTimePhaseEnumSchema } from "~/game-time/schema/GameTimePhaseEnumSchema";

const phaseByQuarter = [
	GameTimePhaseEnumSchema.enum.Midnight,
	GameTimePhaseEnumSchema.enum.Dawn,
	GameTimePhaseEnumSchema.enum.Noon,
	GameTimePhaseEnumSchema.enum.Dusk,
] as const;

/** Projects facts from the canonical minutes; interval starts are inclusive and ends exclusive. */
export const readGameTimeFn = (time: GameTimeSchema.Type) => ({
	period:
		time >= 360 && time < 1080
			? GameTimePeriodEnumSchema.enum.Day
			: GameTimePeriodEnumSchema.enum.Night,
	phase: time % 360 < 90 ? phaseByQuarter[Math.floor(time / 360)] : undefined,
});

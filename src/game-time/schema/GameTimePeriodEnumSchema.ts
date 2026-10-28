import { z } from "zod";

export const GameTimePeriodEnumSchema = z
	.enum({
		Day: "day",
		Night: "night",
	})
	.meta({
		id: "GameTimePeriodEnumSchema",
		description: "Canonical daylight period; dawn belongs to day and dusk belongs to night.",
	});

export type GameTimePeriodEnumSchema = typeof GameTimePeriodEnumSchema;
export namespace GameTimePeriodEnumSchema {
	export type Type = z.infer<GameTimePeriodEnumSchema>;
}

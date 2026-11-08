import { z } from "zod";

export const CheatAvailabilitySchema = z.boolean().meta({
	id: "CheatAvailabilitySchema",
	description:
		"The global player permission for cheat tooling and engine commands, independent of saves.",
});

export type CheatAvailabilitySchema = typeof CheatAvailabilitySchema;

export namespace CheatAvailabilitySchema {
	export type Type = z.infer<CheatAvailabilitySchema>;
}

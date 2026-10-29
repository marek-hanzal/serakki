import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Hours or HH:mm enter the canonical game-minute contract. */
export const readGameTimeInputFn = (value: string): GameTimeSchema.Type | undefined => {
	const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(value.trim());
	if (match === null) return undefined;
	const hours = Number(match[1]);
	return hours < 24 ? hours * 60 + Number(match[2] ?? 0) : undefined;
};

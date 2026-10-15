import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

const intervals = {
	"5-min": 300_000,
	"30-min": 1_800_000,
	"4-hour": 14_400_000,
} as const;

/** Each rolling checkpoint independently initializes or refreshes after its own interval. */
export const isGameSaveCheckpointDueFn = ({
	slot,
	savedAt,
	nowMs,
}: {
	readonly slot: GameSaveSlotSchema.Type;
	readonly savedAt: number | null;
	readonly nowMs: number;
}): boolean =>
	slot !== "current" &&
	slot !== "manual" &&
	(savedAt === null || nowMs - savedAt >= intervals[slot]);

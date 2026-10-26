import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";

export const CursorSlotLabels = {
	default: "Default cursor",
	pan: "Pan cursor",
	drag: "Drag cursor",
} as const satisfies Record<CursorSlotEnumSchema.Type, string>;

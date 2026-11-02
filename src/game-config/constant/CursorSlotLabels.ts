import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";

export const CursorSlotLabels = {
	default: "Default cursor",
	grab: "Grab cursor",
	action: "Action cursor",
	queue: "Fill queue cursor",
	back: "Back cursor",
	wait: "Wait cursor",
	pan: "Pan cursor",
	drag: "Drag cursor",
	"drag-apply-receive": "Apply / Receive cursor",
	"drag-swap": "Swap cursor",
	blocked: "Blocked cursor",
	"edge-left": "Scroll left cursor",
	"edge-right": "Scroll right cursor",
	"edge-up": "Scroll up cursor",
	"edge-down": "Scroll down cursor",
} as const satisfies Record<CursorSlotEnumSchema.Type, string>;

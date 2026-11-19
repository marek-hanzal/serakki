import type { CursorSemantic } from "~studio/ui/type/CursorSemantic";

/** Static Tailwind classes for the finite native cursor vocabulary. */
export const CursorClassName = {
	auto: "cursor-auto",
	default: "cursor-default",
	grab: "cursor-grab",
	grabbing: "cursor-grabbing",
	"not-allowed": "cursor-not-allowed",
	pointer: "cursor-pointer",
	progress: "cursor-progress",
	text: "cursor-text",
	wait: "cursor-wait",
} as const satisfies Record<CursorSemantic, string>;

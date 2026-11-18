import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import {
	Focus,
	Grid3X3,
	LocateFixed,
	MoveDiagonal2,
	Scan,
	SquareDashed,
	type LucideIcon,
} from "lucide-react";

export const BoardDistancePresentation = {
	any: {
		description: "Every cell in this Space, including the starting cell.",
		icon: Grid3X3,
		label: "Any",
		phrase: "in this Space",
	},
	self: {
		description: "Only the starting cell.",
		icon: LocateFixed,
		label: "Self",
		phrase: "on the starting cell",
	},
	close: {
		description: "The surrounding cells, including diagonals.",
		icon: Focus,
		label: "Close",
		phrase: "exactly 1 cell away (including diagonals)",
	},
	"near-close": {
		description: "1 or 2 cells away, including diagonals; skips the starting cell.",
		icon: Scan,
		label: "Near-Close",
		phrase: "1–2 cells away (including diagonals)",
	},
	near: {
		description: "The outer ring exactly 2 cells away, including diagonals.",
		icon: SquareDashed,
		label: "Near",
		phrase: "exactly 2 cells away (including diagonals)",
	},
	far: {
		description: "Every other cell in this Space, including nearby cells.",
		icon: MoveDiagonal2,
		label: "Far",
		phrase: "anywhere in this Space except the starting cell",
	},
} as const satisfies Record<DistanceSchema.Type, BoardDistancePresentation.Entry>;

export namespace BoardDistancePresentation {
	export interface Entry {
		readonly description: string;
		readonly icon: LucideIcon;
		readonly label: string;
		readonly phrase: string;
	}
}

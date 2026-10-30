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
	},
	self: {
		description: "Only the starting cell.",
		icon: LocateFixed,
		label: "Self",
	},
	close: {
		description: "The surrounding cells, including diagonals.",
		icon: Focus,
		label: "Close",
	},
	"near-close": {
		description: "1 or 2 cells away, including diagonals; skips the starting cell.",
		icon: Scan,
		label: "Near-Close",
	},
	near: {
		description: "The outer ring exactly 2 cells away, including diagonals.",
		icon: SquareDashed,
		label: "Near",
	},
	far: {
		description: "Every other cell in this Space, including nearby cells.",
		icon: MoveDiagonal2,
		label: "Far",
	},
} as const satisfies Record<DistanceSchema.Type, Presentation>;

interface Presentation {
	readonly description: string;
	readonly icon: LucideIcon;
	readonly label: string;
}

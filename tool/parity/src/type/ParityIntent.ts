import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

type Location = BoardLocationSchema.Type;

/** A Board Item as the player observes it; adapters add their own protocol stamps. */
export interface ParityItem {
	readonly itemId: number;
	readonly itemUid: number;
	readonly location: Location;
}

/** An exact Item reference for tool paths and revision-sensitive player paths. */
interface ParityExactItem {
	readonly itemId: number;
	readonly revision: number;
}

/** A Board cell targeted by a drop, with the occupant the player saw there. */
export interface ParityTarget {
	readonly location: Location;
	readonly occupant: {
		readonly itemId: number;
		readonly itemUid: number;
	} | null;
}

/**
 * Engine-neutral gameplay intent. It mirrors the Game Worker operations without
 * protocol stamps (Board epochs, watch IDs, interaction and view revisions), which
 * every adapter derives from its own engine. Identities are canonical and the
 * lockstep runner translates them per engine.
 */
export type ParityIntent =
	| {
			readonly op: "game.start";
	  }
	| {
			readonly op: "session.preferences";
			readonly simpleMode: boolean;
			readonly cheats: boolean;
	  }
	| {
			readonly op: "game.acknowledgeEntry";
	  }
	| {
			readonly op: "simulation.advance";
			readonly steps: number;
	  }
	| {
			readonly op: "cheat.setSpeedUp";
			readonly enabled: boolean;
	  }
	| {
			readonly op: "cheat.setWorldTime";
			readonly timeOfDayMs: number;
	  }
	| {
			readonly op: "cheat.spawnItem";
			readonly itemUid: number;
			readonly origin?: Location;
	  }
	| {
			readonly op: "cheat.removeItem";
			readonly origin: "board";
			readonly item: ParityItem;
	  }
	| {
			readonly op: "cheat.removeItem";
			readonly origin: "tool";
			readonly item: ParityExactItem;
	  }
	| {
			readonly op: "studio.showSpace";
			readonly space: number;
	  }
	| {
			readonly op: "studio.relocateItem";
			readonly itemId: number;
			readonly location: Location;
	  }
	| {
			readonly op: "studio.resetSpace";
			readonly space: number;
			readonly spaceUid: number;
	  }
	| {
			readonly op: "production.start";
			readonly origin: "board" | "detail" | "tool";
			readonly owner: ParityItem;
			readonly productionUid: number;
	  }
	| {
			readonly op: "production.cancelJob";
			readonly origin: "board" | "detail" | "tool";
			readonly owner: ParityItem;
			readonly jobId: number;
	  }
	| {
			readonly op: "item.activate";
			readonly origin: "board" | "detail";
			readonly item: ParityItem;
	  }
	| {
			readonly op: "interaction.start";
			readonly origin: "board" | "detail";
			readonly source: ParityItem;
	  }
	| {
			readonly op: "interaction.target";
			readonly target: ParityTarget;
	  }
	| {
			readonly op: "interaction.execute";
			readonly target: ParityTarget;
	  }
	| {
			readonly op: "interaction.drop";
			readonly origin: "board" | "detail";
			readonly source: ParityItem;
			readonly target: ParityTarget;
	  }
	| {
			readonly op: "interaction.exact";
			readonly source: ParityExactItem & {
				readonly location: Location;
			};
			readonly target: {
				readonly location: Location;
				readonly occupant: ParityExactItem | null;
			};
	  }
	| {
			readonly op: "interaction.cancel";
	  }
	| {
			readonly op: "view.select";
			readonly detailItemId: number | null;
	  }
	| {
			readonly op: "publication.consume";
	  }
	| {
			readonly op: "board.read";
			readonly space?: number;
	  }
	| {
			readonly op: "studio.instances";
			readonly itemIds?: readonly number[];
			readonly itemUids?: readonly number[];
			readonly space?: number;
	  }
	| {
			readonly op: "studio.productionStatus";
			readonly ownerItemId: number;
	  }
	| {
			readonly op: "studio.boardText";
			readonly space?: number;
	  }
	| {
			readonly op: "studio.inspectState";
			readonly itemId: number | null;
	  }
	| {
			readonly op: "checkpoint.restore";
	  };

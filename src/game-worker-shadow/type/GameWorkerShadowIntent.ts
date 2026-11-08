import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** Exact domain write intents; internal init/hold/drop operations never enter the client protocol. */
export type GameWorkerShadowIntent =
	| GameWorkerProtocolSchema.Operation
	| {
			readonly op: "game.start";
			readonly payload: Record<string, never>;
	  }
	| {
			readonly op: "interaction.hold";
			readonly payload: BoardItemReference;
	  }
	| {
			readonly op: "interaction.release";
			readonly payload: ItemMovementHold;
	  }
	| {
			readonly op: "interaction.drop";
			readonly payload: DropItemCommand;
	  };

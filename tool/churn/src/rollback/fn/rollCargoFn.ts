import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { drawFn } from "../../random/fn/drawFn";
import { RollbackCargo } from "../constant/RollbackCargo";

/** Predicts the shipment selected by one xoshiro128** word and the saved stream after that draw. */
export const rollCargoFn = (initial: GameRandomStateSchema.Type) => {
	const [plug, shipment] = RollbackCargo;
	const { ticket, random } = drawFn(initial, plug.weight + shipment.weight);
	return {
		random,
		itemUid: ticket < plug.weight ? plug.itemUid : shipment.itemUid,
	};
};

import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
const GameEngineLeaseTypeId = Symbol("GameEngineLease");

/** Opaque scoped claim on one exact renderer Game resource acquisition. */
export interface GameEngineLease {
	readonly [GameEngineLeaseTypeId]: typeof GameEngineLeaseTypeId;
	readonly resource: InstalledGameEngineResource;
}

export namespace GameEngineLease {
	/** Constructs the opaque claim; the owning service separately tracks its live record. */
	export const makeFn = (resource: InstalledGameEngineResource): GameEngineLease => ({
		[GameEngineLeaseTypeId]: GameEngineLeaseTypeId,
		resource,
	});
}

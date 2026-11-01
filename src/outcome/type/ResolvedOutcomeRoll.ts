import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ResolvedOutcome } from "./ResolvedOutcome";

/** A complete roll retains its origin even when settlement removes the owner. */
export interface ResolvedOutcomeRoll {
	readonly spaceExecution?: SpaceExecutionIdentity;
	readonly origin: BoardLocationSchema.Type;
	readonly placementOrigin?: BoardLocationSchema.Type;
	readonly outcome: readonly ResolvedOutcome[];
}

import { Data } from "effect";

import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** An exact cheat spawn cannot claim the requested Board cell. */
export class CheatItemPositionUnavailableError extends Data.TaggedError(
	"CheatItemPositionUnavailableError",
)<{
	readonly location: BoardLocationSchema.Type;
	readonly reason: "out-of-bounds" | "disabled" | "occupied" | "delivery-origin";
	readonly message: string;
}> {}

import { Context, type Effect } from "effect";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { readItemPhysicalAncestryFx } from "~/item-location/fx/readItemPhysicalAncestryFx";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";

/** Optional lazy ownership lookups for readers of one immutable Runtime. */
export class ItemPhysicalContextFx extends Context.Service<
	ItemPhysicalContextFx,
	ItemPhysicalContextFx.Service
>()("ItemPhysicalContextFx") {}

export namespace ItemPhysicalContextFx {
	export interface Service {
		readonly runtime: RuntimeSchema.Type;
		readonly readFx: (
			item: RuntimeItemSchema.Type,
		) => Effect.Effect<readItemPhysicalAncestryFx.Result, ItemNotFoundError>;
	}
}

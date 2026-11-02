import { Context, type Effect } from "effect";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Optional preparation for repeated reads of one immutable observation snapshot. */
export class ItemQueryCandidatesFx extends Context.Service<
	ItemQueryCandidatesFx,
	ItemQueryCandidatesFx.Service
>()("ItemQueryCandidatesFx") {
	//
}

export namespace ItemQueryCandidatesFx {
	export interface Service {
		readonly runtime: RuntimeSchema.Type;
		/** Local direct roots plus all held candidates, in original Runtime order. */
		readonly readFx: (space: IdSchema.Type) => Effect.Effect<readonly RuntimeItemSchema.Type[]>;
		/** Only direct Board occupants in the surrounding 3×3 cells, in original Runtime order. */
		readonly readNearbyBoardFx: (
			origin: BoardLocationSchema.Type,
		) => Effect.Effect<readonly RuntimeItemSchema.Type[]>;
	}
}

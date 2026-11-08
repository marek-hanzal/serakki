import { Data } from "effect";

import type { ItemHold } from "~/item-interaction/type/ItemHold";

export class ItemHoldConflictError extends Data.TaggedError("ItemHoldConflictError")<ItemHold> {}

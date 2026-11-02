import { Context } from "effect";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/**
 * Runtime-owned preparation for exact immutable Item arrays. These imperative
 * callbacks run inside executing Fx operations, never inside pure project Fn.
 */
export class RuntimeItemIndexFx extends Context.Service<
	RuntimeItemIndexFx,
	RuntimeItemIndexFx.Service
>()("RuntimeItemIndexFx") {}

export namespace RuntimeItemIndexFx {
	export interface Population {
		/** Direct Board and Delivery roots, retaining original occurrence order. */
		readonly bySpace: ReadonlyMap<IdSchema.Type, readonly number[]>;
		/** Every held occurrence; consumers still resolve ancestry after filtering. */
		readonly held: readonly number[];
	}

	export interface Service {
		/** Lazily prepare topology; callers read Item values from these exact items. */
		readonly readPopulationFn: (items: readonly RuntimeItemSchema.Type[]) => Population;
		/**
		 * First matching ID or ID+UID ordinal, or -1. Never builds an index for a
		 * lookup; an unknown array or a first-ID UID mismatch uses a native scan.
		 */
		readonly findSlotFn: (
			items: readonly RuntimeItemSchema.Type[],
			itemId: IdSchema.Type,
			itemUid?: IdSchema.Type,
		) => number;
		/**
		 * The mutation owner guarantees identical IDs at every ordinal and unchanged
		 * direct-root Space/held membership. Both arrays must remain immutable.
		 * No full scan verifies this receipt; a changed length is an invariant defect.
		 */
		readonly shareTopologyFn: (
			previous: readonly RuntimeItemSchema.Type[],
			next: readonly RuntimeItemSchema.Type[],
		) => void;
	}
}

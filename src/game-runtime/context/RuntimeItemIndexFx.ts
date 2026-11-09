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
		/** Preserves the sequential fallback for conflicting duplicate identities. */
		readonly hasDuplicateIds: boolean;
		/** Board membership, retaining original occurrence order. */
		readonly bySpace: ReadonlyMap<IdSchema.Type, readonly number[]>;
	}

	export interface Service {
		/** Lazily prepare topology; callers read Item values from these exact items. */
		readonly readPopulationFn: (items: readonly RuntimeItemSchema.Type[]) => Population;
		/** Borrow full, unique ordinals for this exact array without preparing anything. */
		readonly readPreparedSlotsFn: (
			items: readonly RuntimeItemSchema.Type[],
		) => ReadonlyMap<IdSchema.Type, number> | undefined;
		/** Prepare only one Space's occurrence order unless full topology already exists. */
		readonly readSpaceOrdinalsFn: (
			items: readonly RuntimeItemSchema.Type[],
			space: IdSchema.Type,
		) => readonly number[];
		/**
		 * First matching ID or ID+UID ordinal, or -1; never builds a full index.
		 * Unknown arrays and full-index UID mismatches use native scans. Proven-unique
		 * sparse preparation may reject a UID mismatch directly.
		 */
		readonly findSlotFn: (
			items: readonly RuntimeItemSchema.Type[],
			itemId: IdSchema.Type,
			itemUid?: IdSchema.Type,
		) => number;
		/**
		 * The mutation owner guarantees identical IDs at every ordinal and unchanged
		 * Board Space membership. Both arrays must remain immutable.
		 * No full scan verifies this receipt; a changed length is an invariant defect.
		 */
		readonly shareTopologyFn: (
			previous: readonly RuntimeItemSchema.Type[],
			next: readonly RuntimeItemSchema.Type[],
		) => void;
		/** One exact removed ordinal, with every surviving occurrence unchanged and in order. */
		readonly shareRemovalFn: (
			previous: readonly RuntimeItemSchema.Type[],
			next: readonly RuntimeItemSchema.Type[],
			removedOrdinal: number,
		) => void;
		/** Exact unchanged prefix followed by appended Items; collisions decline sparse carry. */
		readonly shareAppendFn: (
			previous: readonly RuntimeItemSchema.Type[],
			next: readonly RuntimeItemSchema.Type[],
		) => void;
	}
}

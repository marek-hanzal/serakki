import { Context } from "effect";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";

/**
 * Runtime-owned preparation for exact immutable Item arrays and Job-owner relations. These imperative
 * callbacks run inside executing Fx operations, never inside pure project Fn.
 */
export class RuntimeItemIndexFx extends Context.Service<
	RuntimeItemIndexFx,
	RuntimeItemIndexFx.Service
>()("RuntimeItemIndexFx") {}

export namespace RuntimeItemIndexFx {
	export interface DeliveryPopulation {
		/** Every held occurrence; consumers still resolve ancestry after filtering. */
		readonly held: readonly number[];
		/** All Delivery occurrences in Runtime order, independent of travel phase. */
		readonly deliveries: readonly number[];
		/** Preserves the sequential fallback for conflicting duplicate identities. */
		readonly hasDuplicateIds: boolean;
	}

	export interface Population extends DeliveryPopulation {
		/** Direct Board and Delivery roots, retaining original occurrence order. */
		readonly bySpace: ReadonlyMap<IdSchema.Type, readonly number[]>;
	}

	export interface Service {
		/** Lazily prepare topology; callers read Item values from these exact items. */
		readonly readPopulationFn: (items: readonly RuntimeItemSchema.Type[]) => Population;
		/** Read already-prepared exact topology; never creates a cell or builds an index. */
		readonly peekPopulationFn: (
			items: readonly RuntimeItemSchema.Type[],
		) => Population | undefined;
		/** Includes sparse structural carry without preparing the whole Space population. */
		readonly peekDeliveryPopulationFn: (
			items: readonly RuntimeItemSchema.Type[],
		) => DeliveryPopulation | undefined;
		/** Exact immutable Jobs; a missed owner cohort replaces preparation, never certifies validity. */
		readonly readJobExecutionsFn: (
			jobs: readonly JobSchema.Type[],
			ownerItemIds: ReadonlySet<IdSchema.Type>,
		) => ReadonlyMap<IdSchema.Type, ReadonlySet<IdSchema.Type>>;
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
		 * direct-root Space/held and Delivery/non-Delivery membership.
		 * Both arrays must remain immutable; Board/Delivery conversion cannot share.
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

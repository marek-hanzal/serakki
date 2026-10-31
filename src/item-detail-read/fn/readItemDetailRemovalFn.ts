import { match } from "ts-pattern";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";

export namespace readItemDetailRemovalFn {
	export interface Snapshot {
		readonly snapshot: RuntimeItemSchema.Type;
		readonly reason: "expired" | "gone";
	}
}

/** Reads the exact removed instance carried by a successful commit; never reconstructs its state. */
export const readItemDetailRemovalFn = (
	transition: CommittedTransitionSchema.Type,
	itemId: string,
): readItemDetailRemovalFn.Snapshot | undefined => {
	if (transition.runtime.items.some((item) => item.id === itemId)) return undefined;
	let snapshot: RuntimeItemSchema.Type | undefined;
	let reason: readItemDetailRemovalFn.Snapshot["reason"] = "gone";
	for (const event of transition.events) {
		match(event)
			.with(
				{
					type: "item:removed",
					snapshot: {
						id: itemId,
					},
				},
				({ snapshot: removed }) => {
					snapshot = removed;
				},
			)
			.with(
				{
					type: "item:expired",
					itemId,
				},
				() => {
					reason = "expired";
				},
			)
			.otherwise(() => {});
	}
	return snapshot === undefined
		? undefined
		: {
				snapshot,
				reason,
			};
};

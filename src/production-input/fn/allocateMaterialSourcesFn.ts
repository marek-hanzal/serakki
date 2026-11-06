export namespace allocateMaterialSourcesFn {
	export interface Slot {
		readonly inputIndex: number;
		/** Eligible runtime identities in the caller's deterministic source order. */
		readonly itemIds: readonly string[];
		/** Exact additional quantity after fixed stored/in-flight claims. */
		readonly quantity: number;
	}

	export interface Entry {
		readonly inputIndex: number;
		readonly sourceItemId: string;
	}
}

/** Allocates disjoint material identities; overlapping groups may require an alternating path. */
export const allocateMaterialSourcesFn = (
	inputs: readonly allocateMaterialSourcesFn.Slot[],
): readonly allocateMaterialSourcesFn.Entry[] => {
	const slots = inputs.map((input) => ({
		...input,
		nextCandidateIndex: 0,
		selected: new Set<string>(),
	}));
	type Slot = (typeof slots)[number];
	const ownerByItemId = new Map<string, Slot>();
	const allocateOneFn = (start: Slot): boolean => {
		// Claims only grow, even when their owners change. Resume only this direct scan;
		// the fallback must revisit occupied candidates to find alternating paths.
		while (start.nextCandidateIndex < start.itemIds.length) {
			const itemId = start.itemIds[start.nextCandidateIndex++];
			if (itemId === undefined || ownerByItemId.has(itemId)) continue;
			start.selected.add(itemId);
			ownerByItemId.set(itemId, start);
			return true;
		}
		const pending = [
			start,
		];
		const pathBySlot = new Map<
			Slot,
			{
				readonly slot: Slot;
				readonly itemId: string;
			}
		>();
		const visited = new Set([
			start,
		]);
		for (const slot of pending) {
			for (const itemId of slot.itemIds) {
				const owner = ownerByItemId.get(itemId);
				if (owner === undefined) {
					let destination = slot;
					let availableId = itemId;
					while (true) {
						destination.selected.add(availableId);
						ownerByItemId.set(availableId, destination);
						const path = pathBySlot.get(destination);
						if (path === undefined) return true;
						destination.selected.delete(path.itemId);
						availableId = path.itemId;
						destination = path.slot;
					}
				}
				if (visited.has(owner)) continue;
				visited.add(owner);
				pathBySlot.set(owner, {
					slot,
					itemId,
				});
				pending.push(owner);
			}
		}
		return false;
	};
	// Preserve narrow-first choices; reroute an earlier claim to satisfy another input.
	const orderedSlots = [
		...slots,
	].sort((a, b) => a.itemIds.length - b.itemIds.length);
	for (const slot of orderedSlots) {
		while (slot.selected.size < slot.quantity) if (!allocateOneFn(slot)) break;
	}
	return orderedSlots.flatMap((slot) =>
		slot.itemIds
			.filter((id) => slot.selected.has(id))
			.map((sourceItemId) => ({
				inputIndex: slot.inputIndex,
				sourceItemId,
			})),
	);
};

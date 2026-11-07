export namespace allocateMaterialSourcesFn {
	export interface Slot {
		readonly inputIndex: number;
		/** Eligible runtime identities in the caller's deterministic source order. */
		readonly itemIds: readonly string[];
		/** Exact number of distinct identities required by this input. */
		readonly quantity: number;
	}
}

/** Allocates disjoint material identities; overlapping groups may require an alternating path. */
export const allocateMaterialSourcesFn = (
	inputs: readonly allocateMaterialSourcesFn.Slot[],
): ReadonlyMap<number, readonly string[]> => {
	const slots = inputs.map((input) => ({
		...input,
		nextCandidateIndex: 0,
		selected: new Set<string>(),
	}));
	type Slot = (typeof slots)[number];
	const ownerByItemId = new Map<string, Slot>();
	const findReassignmentPathFn = (start: Slot, owners: ReadonlyMap<string, Slot>) => {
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
				const owner = owners.get(itemId);
				if (owner === undefined)
					return {
						slot,
						itemId,
						pathBySlot,
					};
				if (visited.has(owner)) continue;
				visited.add(owner);
				pathBySlot.set(owner, {
					slot,
					itemId,
				});
				pending.push(owner);
			}
		}
		return undefined;
	};
	const allocateOneFn = (start: Slot): boolean => {
		// Resume direct scans, but search every candidate again when rerouting occupied slots.
		while (start.nextCandidateIndex < start.itemIds.length) {
			const itemId = start.itemIds[start.nextCandidateIndex++];
			if (itemId === undefined || ownerByItemId.has(itemId)) continue;
			start.selected.add(itemId);
			ownerByItemId.set(itemId, start);
			return true;
		}
		const reassignment = findReassignmentPathFn(start, ownerByItemId);
		if (reassignment === undefined) return false;
		// Only a complete path changes ownership; failed searches leave all allocations intact.
		let destination = reassignment.slot;
		let availableId = reassignment.itemId;
		while (true) {
			destination.selected.add(availableId);
			ownerByItemId.set(availableId, destination);
			const path = reassignment.pathBySlot.get(destination);
			if (path === undefined) return true;
			destination.selected.delete(path.itemId);
			availableId = path.itemId;
			destination = path.slot;
		}
	};
	// Preserve narrow-first choices; reroute an earlier claim to satisfy another input.
	const orderedSlots = [
		...slots,
	].sort((a, b) => a.itemIds.length - b.itemIds.length);
	for (const slot of orderedSlots) {
		while (slot.selected.size < slot.quantity) if (!allocateOneFn(slot)) break;
	}
	// Reassignment changes Set insertion order; callers receive the original candidate order.
	return new Map(
		orderedSlots.map((slot) => [
			slot.inputIndex,
			slot.itemIds.filter((id) => slot.selected.has(id)),
		]),
	);
};

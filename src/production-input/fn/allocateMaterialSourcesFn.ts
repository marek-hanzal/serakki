export namespace allocateMaterialSourcesFn {
	export interface Slot {
		readonly inputIndex: number;
		/** Eligible runtime identities in the caller's deterministic source order. */
		readonly itemIds: readonly string[];
		/** Additional quantities after fixed stored/in-flight claims. */
		readonly min: number;
		readonly max: number;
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
		selected: new Set<string>(),
	}));
	type Slot = (typeof slots)[number];
	const ownerByItemId = new Map<string, Slot>();
	const allocateOneFn = (start: Slot): boolean => {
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
	// Preserve existing narrow-first choices; reroute an earlier claim only to rescue a minimum.
	const requiredSlots = [
		...slots,
	].sort((a, b) => a.itemIds.length - b.itemIds.length);
	for (const slot of requiredSlots) {
		while (slot.selected.size < Math.min(slot.min, slot.max)) if (!allocateOneFn(slot)) break;
	}
	const entries = requiredSlots.flatMap((slot) =>
		slot.itemIds
			.filter((id) => slot.selected.has(id))
			.map((sourceItemId) => ({
				inputIndex: slot.inputIndex,
				sourceItemId,
			})),
	);
	// Optional supply never competes with an unmet minimum or changes a required allocation.
	for (const slot of slots) {
		for (const itemId of slot.itemIds) {
			if (slot.selected.size >= slot.max) break;
			if (ownerByItemId.has(itemId)) continue;
			slot.selected.add(itemId);
			ownerByItemId.set(itemId, slot);
			entries.push({
				inputIndex: slot.inputIndex,
				sourceItemId: itemId,
			});
		}
	}
	return entries;
};

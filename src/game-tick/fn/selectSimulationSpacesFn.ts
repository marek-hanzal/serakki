import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

const readSlotFn = (id: string, slots: number) => {
	let hash = 2166136261;
	for (let index = 0; index < id.length; index++)
		hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
	return (hash >>> 0) % slots;
};

/** Stable instance slots need no membership registry or navigation bookkeeping. */
export const selectSimulationSpacesFn = (runtime: RuntimeSchema.Type) => {
	const slots = Math.max(1, Math.ceil(BackgroundSimulationWindowMs / SimulationStepMs));
	const cursor = (runtime.spaceSimulationCursor ?? 0) % slots;
	const spaces = new Set([
		runtime.currentSpace,
	]);
	// Other rooms' creation, destruction or reset cannot change an existing slot.
	for (const instance of Object.keys(runtime.spaceUidByInstance))
		if (readSlotFn(instance, slots) === cursor) spaces.add(instance);
	return {
		spaces,
		nextCursor: (cursor + 1) % slots,
	};
};

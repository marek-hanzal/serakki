import type { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";
import type { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";

/** Advances only accepted simulation time; clock cheats and wall-clock passage cannot finish a transition. */
export const advanceAtmosphereTransitionsFn = (
	states: AtmosphereStateBySpaceSchema.Type | undefined,
	minutes: number,
	initializedInstances: SpaceUidByInstanceSchema.Type,
) => {
	if (states === undefined) return states;
	let advanced: AtmosphereStateBySpaceSchema.Type | undefined;
	for (const space of Object.keys(states)) {
		if (!Object.hasOwn(initializedInstances, space)) continue;
		const state = states[space];
		const transition = state.transition;
		if (transition === undefined) continue;
		const elapsed = Math.round((transition.elapsed + minutes) * 10000) / 10000;
		advanced ??= {
			...states,
		};
		advanced[space] =
			elapsed >= transition.duration
				? {
						atmosphereUid: state.atmosphereUid,
					}
				: {
						...state,
						transition: {
							...transition,
							elapsed,
						},
					};
	}
	return advanced ?? states;
};

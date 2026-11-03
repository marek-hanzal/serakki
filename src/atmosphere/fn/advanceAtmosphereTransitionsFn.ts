import type { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";

/** Advances only accepted simulation time; clock cheats and wall-clock passage cannot finish a transition. */
export const advanceAtmosphereTransitionsFn = (
	states: AtmosphereStateBySpaceSchema.Type | undefined,
	minutes: number,
	spaces?: ReadonlySet<string>,
) => {
	if (states === undefined || !Object.values(states).some((s) => s.transition !== undefined))
		return states;
	return Object.fromEntries(
		Object.entries(states).map(([space, state]) => {
			if (state.transition === undefined || (spaces !== undefined && !spaces.has(space)))
				return [
					space,
					state,
				];
			const elapsed = Math.round((state.transition.elapsed + minutes) * 10000) / 10000;
			return [
				space,
				elapsed >= state.transition.duration
					? {
							atmosphereUid: state.atmosphereUid,
						}
					: {
							...state,
							transition: {
								...state.transition,
								elapsed,
							},
						},
			];
		}),
	);
};

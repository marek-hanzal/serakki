import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** A copy owns fresh project-wide Line identities and preserves every local binding. */
export const copySpaceFn = (space: SpaceSchema.Type, uid: string): SpaceSchema.Type => {
	const copy = structuredClone(space);
	const rekeyLinesFn = (owner: string, lines: WeightedLinesSchema.Type) =>
		lines.map((candidate, index) => ({
			...candidate,
			uid: JSON.stringify([
				"space-line",
				uid,
				owner,
				index,
			]),
		}));
	return {
		...copy,
		uid,
		title: `${space.title} (copy)`,
		reactions: copy.reactions?.map((reaction) =>
			reaction.type === "sequence"
				? reaction
				: {
						...reaction,
						lines: rekeyLinesFn(
							JSON.stringify([
								"reaction",
								reaction.uid,
							]),
							reaction.lines,
						),
					},
		),
		interval:
			copy.interval === undefined || copy.interval.type === "sequence"
				? copy.interval
				: {
						...copy.interval,
						lines: rekeyLinesFn("interval", copy.interval.lines),
					},
		lifetime:
			copy.lifetime === undefined || copy.lifetime.type === "sequence"
				? copy.lifetime
				: {
						...copy.lifetime,
						lines: rekeyLinesFn("lifetime", copy.lifetime.lines),
					},
	};
};

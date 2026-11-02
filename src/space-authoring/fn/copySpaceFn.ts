import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";

/** A copy owns fresh project-wide Line identities and preserves every local binding. */
export const copySpaceFn = (space: SpaceSchema.Type, uid: string): SpaceSchema.Type => {
	const copy = structuredClone(space);
	const lineUids = new Map(
		copy.lines.map((line, index) => [
			line.uid,
			JSON.stringify([
				"space-line",
				uid,
				index,
			]),
		]),
	);
	const referencesFn = (references: readonly LineReferenceSchema.Type[]) =>
		references.map((reference) => ({
			...reference,
			lineUid: lineUids.get(reference.lineUid) ?? reference.lineUid,
		}));
	return {
		...copy,
		uid,
		title: `${space.title} (copy)`,
		lines: copy.lines.map((line) => ({
			...line,
			uid: lineUids.get(line.uid) ?? line.uid,
		})),
		reactions: copy.reactions?.map((reaction) => ({
			...reaction,
			lines: referencesFn(reaction.lines),
		})),
		interval:
			copy.interval === undefined
				? undefined
				: {
						...copy.interval,
						lines: referencesFn(copy.interval.lines),
					},
		lifetime:
			copy.lifetime === undefined
				? undefined
				: {
						...copy.lifetime,
						lines: referencesFn(copy.lifetime.lines),
					},
	};
};

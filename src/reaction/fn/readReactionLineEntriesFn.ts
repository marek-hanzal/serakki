import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

export namespace readReactionLineEntriesFn {
	export type Action<Line> =
		| {
				readonly type: "sequence";
		  }
		| {
				readonly type?: never;
				readonly lines: readonly Line[];
		  };
}

/** Enumerates owned recipe bodies and candidate gates relative to the authored owner. */
export const readReactionLineEntriesFn = (owner: {
	readonly reactions?: readonly ReactionSchema.Type[];
}) =>
	(owner.reactions ?? []).flatMap((reaction, reactionIndex) =>
		reaction.type === "sequence"
			? []
			: reaction.lines.map((line, index) => ({
					line,
					available: line.available,
					path: [
						"reactions",
						reactionIndex,
						"lines",
						index,
					] satisfies Array<string | number>,
				})),
	);

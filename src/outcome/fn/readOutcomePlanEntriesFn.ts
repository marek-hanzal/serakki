import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

type Path = readonly (string | number)[];
type Line = Pick<LineSchema.Type, "uid" | "title" | "outcome">;

export namespace readOutcomePlanEntriesFn {
	export interface Entry {
		readonly outcome: OutcomePlanSchema.Type | DirectOutcomeSequenceSchema.Type;
		readonly path: Path;
		readonly line?: Line;
	}
}

/** Keeps each Outcome plan at its actual authored path, with Line identity only when it has one. */
export const readOutcomePlanEntriesFn = (
	lines: readonly {
		readonly line: Line;
		readonly path: Path;
	}[],
	sequences: readonly {
		readonly outcome: DirectOutcomeSequenceSchema.Type;
		readonly path: Path;
	}[],
) => {
	const entries: readOutcomePlanEntriesFn.Entry[] = [];
	for (const { line, path } of lines)
		if (line.outcome !== undefined)
			entries.push({
				outcome: line.outcome,
				path: [
					...path,
					"outcome",
				],
				line,
			});
	entries.push(...sequences);
	return entries;
};

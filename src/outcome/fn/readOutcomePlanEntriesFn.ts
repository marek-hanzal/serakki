import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

type Path = readonly (string | number)[];
type Line = Pick<LineSchema.Type, "uid" | "title" | "outcome">;

/** Keeps each Outcome plan at its actual authored path, with Line identity only when it has one. */
export const readOutcomePlanEntriesFn = (
	lines: readonly {
		readonly line: Line;
		readonly path: Path;
	}[],
	sequence?: {
		readonly outcome: DirectOutcomeSequenceSchema.Type;
		readonly path: Path;
	},
) => {
	const entries: {
		outcome: OutcomePlanSchema.Type | DirectOutcomeSequenceSchema.Type;
		path: Path;
		line?: Line;
	}[] = [];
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
	if (sequence !== undefined) entries.push(sequence);
	return entries;
};

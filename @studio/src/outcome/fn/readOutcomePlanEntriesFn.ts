import type { z } from "zod";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

type Path = readonly (string | number)[];
type Line = Pick<ProductionLineSchema.Type, "uid" | "title" | "outcome">;

export namespace readOutcomePlanEntriesFn {
	export interface Entry {
		readonly outcome: z.infer<typeof OutcomePlanSchema>;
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
	direct: readonly Pick<readOutcomePlanEntriesFn.Entry, "outcome" | "path">[],
) => {
	const entries: readOutcomePlanEntriesFn.Entry[] = [];
	for (const { line, path } of lines)
		entries.push({
			outcome: line.outcome,
			path: [
				...path,
				"outcome",
			],
			line,
		});
	entries.push(...direct);
	return entries;
};

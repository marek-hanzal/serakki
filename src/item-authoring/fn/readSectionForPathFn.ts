import { match } from "ts-pattern";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

/** Maps one canonical item-schema path to its route-owned form section. */
export const readSectionForPathFn = (
	path: ReadonlyArray<PropertyKey>,
	lines?: ReadonlyArray<Pick<LineSchema.Type, "trigger" | "terminationCause">>,
): SectionId => {
	if (path[0] === "lines" && typeof path[1] === "number") {
		const line = lines?.[path[1]];
		if (line !== undefined) return readLineSectionFn(line);
	}
	return match(path[0])
		.returnType<SectionId>()
		.with("artwork", () => "artwork")
		.with("lighting", () => "lighting")
		.with("units", () => "units")
		.with("merge", () => "merges")
		.with("lifetime", () => "lifetime")
		.with("interval", () => "interval")
		.with("terminationMode", () => "identity")
		.with("lines", "maxQueueSize", () => "production")
		.otherwise(() => "identity");
};

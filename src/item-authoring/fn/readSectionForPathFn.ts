import { match } from "ts-pattern";
import type { SectionId } from "~/item-authoring/type/SectionId";

/** Maps one canonical item-schema path to its route-owned form section. */
export const readSectionForPathFn = (path: ReadonlyArray<PropertyKey>): SectionId => {
	return match(path[0])
		.returnType<SectionId>()
		.with("artwork", () => "artwork")
		.with("lighting", () => "lighting")
		.with("units", () => "units")
		.with("merge", () => "merges")
		.with("lifetime", () => "lifetime")
		.with("interval", () => "interval")
		.with("terminationMode", () => "identity")
		.with("lines", () => "lines")
		.with("production", () => "production")
		.otherwise(() => "identity");
};

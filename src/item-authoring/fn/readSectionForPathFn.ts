import { match } from "ts-pattern";
import type { SectionId } from "~/item-authoring/type/SectionId";

/** Maps one canonical item-schema path to its route-owned form section. */
export const readSectionForPathFn = (path: ReadonlyArray<PropertyKey>): SectionId => {
	return match(path[0])
		.returnType<SectionId>()
		.with("artwork", () => "artwork")
		.with("groups", "groupMembershipChanges", () => "groups")
		.with("lighting", () => "lighting")
		.with("interactions", () => "interactions")
		.with("lifetime", () => "lifetime")
		.with("interval", () => "interval")
		.with("ruleSets", () => "rulesets")
		.with("conditions", () => "conditions")
		.with("influences", () => "influences")
		.with("counters", () => "counters")
		.with("lines", () => "lines")
		.with("production", () => "production")
		.with("reactions", () => "reactions")
		.with("moves", () => "moves")
		.otherwise(() => "identity");
};

import { isMatching, match, P } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { SectionId } from "~/item-authoring/type/SectionId";

/** Maps one canonical item-schema path to its route-owned form section. */
export const readSectionForPathFn = (
	path: ReadonlyArray<PropertyKey>,
	item: {
		readonly interactions?: ReadonlyArray<Pick<InteractionSchema.Type, "on">>;
	},
): SectionId => {
	return match(path[0])
		.returnType<SectionId>()
		.with("artwork", () => "artwork")
		.with("groups", "groupMembershipChanges", () => "groups")
		.with("lighting", () => "lighting")
		.with("interactions", () =>
			isMatching({
				1: P.number,
			})(path)
				? (item.interactions?.[path[1]]?.on ?? "apply")
				: "apply",
		)
		.with("interval", () => "interval")
		.with("conditions", () => "conditions")
		.with("production", () => "production")
		.otherwise(() => "identity");
};

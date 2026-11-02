import { Effect } from "effect";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";

/** Selects semantic appearance without resolving media; retained definitions invent no live subject. */
export const readGameItemMaterialFx = Effect.fnUntraced(function* ({
	item,
	subject,
}: {
	readonly item: ItemSchema.Type;
	readonly subject?: {
		readonly runtime: RuntimeSchema.Type;
		readonly item: RuntimeItemSchema.Type;
	};
}) {
	if (subject === undefined) return item.artwork.materialUid;
	const live = subject.item;
	const alternatives = live.item.artwork.alternatives ?? [];
	if (alternatives.length === 0) return live.item.artwork.materialUid;
	const { origin } = yield* readItemPhysicalContextFx({
		item: live,
		runtime: subject.runtime,
	});
	for (const alternative of alternatives) {
		const condition = yield* evaluateConditionFx({
			conditionUid: alternative.conditionUid,
			definitions: live.item,
			origin,
			subjectItemId: live.id,
			subject: live,
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(subject.runtime),
			}),
		);
		if (condition.active) return alternative.materialUid;
	}
	return live.item.artwork.materialUid;
});

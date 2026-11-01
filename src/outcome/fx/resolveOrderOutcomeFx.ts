import { Effect } from "effect";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Capture exact identities in the ordinary pinned query population, never a future successor. */
export const resolveOrderOutcomeFx = Effect.fn("resolveOrderOutcomeFx")(function* ({
	outcome,
	definitions,
	origin,
	contextRuntime,
	subject,
	subjectItemId,
}: {
	readonly outcome: OrderOutcomeSchema.Type;
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
	readonly subject?: RuntimeItemSchema.Type;
	readonly subjectItemId?: string;
}) {
	const runtime = yield* readRuntimeFx();
	if (
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			contextRuntime,
			subject,
			subjectItemId,
			runtime,
			allow: outcome.enable,
			veto: outcome.disable,
		})).active
	)
		return undefined;
	const config = yield* GameConfigFx;
	let candidates: readonly RuntimeItemSchema.Type[];
	let itemUid: string;
	if (outcome.target.type === "self") {
		const self =
			subject ??
			runtime.items.find(({ id }) => id === subjectItemId) ??
			contextRuntime?.items.find(({ id }) => id === subjectItemId);
		if (self === undefined || self.id !== subjectItemId)
			return yield* new OutcomeContextError({
				reason: "missing-self",
			});
		itemUid = self.item.uid;
		candidates = [
			self,
		];
	} else {
		itemUid = outcome.target.query.selector.itemUid;
		candidates = yield* queryFx({
			origin,
			query: outcome.target.query,
			candidates: "board",
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		);
	}
	const target =
		outcome.target.type === "self" ? candidates[0]?.item : config.itemById.get(itemUid);
	if (!target?.production?.lines.some(({ uid }) => uid === outcome.productionUid))
		return yield* new OrderReferenceError({
			itemUid,
			productionUid: outcome.productionUid,
		});
	// Match Autofill's nearest-first Manhattan order and stable y/x/identity ties.
	const distanceFn = (item: RuntimeItemSchema.Type) =>
		item.location.scope === "board"
			? Math.abs(item.location.position.x - origin.position.x) +
				Math.abs(item.location.position.y - origin.position.y)
			: Infinity;
	const boardPositionFn = (item: RuntimeItemSchema.Type) =>
		item.location.scope === "board" ? item.location.position : origin.position;
	return {
		type: "order",
		productionUid: outcome.productionUid,
		candidates: candidates
			.toSorted(
				(a, b) =>
					distanceFn(a) - distanceFn(b) ||
					boardPositionFn(a).y - boardPositionFn(b).y ||
					boardPositionFn(a).x - boardPositionFn(b).x ||
					a.id.localeCompare(b.id),
			)
			.map((item) => ({
				itemId: item.id,
				itemUid: item.item.uid,
				subject: item,
				origin: item.location.scope === "board" ? item.location : origin,
			})),
	} satisfies ResolvedOutcome.Order;
});

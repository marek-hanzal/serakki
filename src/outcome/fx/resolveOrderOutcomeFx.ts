import { Effect } from "effect";
import { match } from "ts-pattern";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { compareItemQueryCandidatesFn } from "~/item-query/fn/compareItemQueryCandidatesFn";
import { queryFx } from "~/item-query/fx/queryFx";
import { OrderReferenceError } from "~/outcome/error/OrderReferenceError";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Capture exact identities in the ordinary pinned query population, never a future successor. */
export const resolveOrderOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	definitions,
	origin,
	contextRuntime,
	subject,
	subjectItemId,
}: {
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "order";
		}
	>;
	readonly definitions: evaluateConditionFx.Props["definitions"];
	readonly origin: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
	readonly subject?: RuntimeItemSchema.Type;
	readonly subjectItemId?: string;
}) {
	const runtime = yield* readRuntimeFx();
	const conditions = readOutcomeConditionsFn(outcome);
	if (
		conditions !== undefined &&
		!(yield* evaluateConditionGateFx({
			definitions,
			origin,
			contextRuntime,
			subject,
			subjectItemId,
			runtime,
			allow: conditions.enable,
			veto: conditions.disable,
		})).active
	)
		return undefined;
	const config = yield* GameConfigFx;
	const { candidates, itemUid, target, selfItemId } = yield* match(outcome.target)
		.with(
			{
				type: "self",
			},
			() =>
				Effect.gen(function* () {
					const self =
						subject ??
						runtime.items.find(({ id }) => id === subjectItemId) ??
						contextRuntime?.items.find(({ id }) => id === subjectItemId);
					if (self === undefined || self.id !== subjectItemId)
						return yield* new OutcomeContextError({
							reason: "missing-self",
						});
					return {
						candidates: [
							self,
						],
						itemUid: self.item.uid,
						target: self.item,
						selfItemId: subjectItemId,
					};
				}),
		)
		.with(
			{
				type: "query",
			},
			({ query }) =>
				Effect.gen(function* () {
					const itemUid = query.selector.itemUid;
					const candidates = yield* queryFx({
						origin,
						query,
						candidates: "board",
					}).pipe(
						Effect.provideService(RuntimeFx, {
							read: Effect.succeed(runtime),
						}),
					);
					return {
						candidates,
						itemUid,
						target: config.itemById.get(itemUid),
						selfItemId: undefined,
					};
				}),
		)
		.exhaustive();
	if (!target?.production?.lines.some(({ uid }) => uid === outcome.productionUid))
		return yield* new OrderReferenceError({
			itemUid,
			productionUid: outcome.productionUid,
		});
	return {
		type: "order",
		selfItemId,
		productionUid: outcome.productionUid,
		candidates: candidates
			.toSorted((left, right) =>
				compareItemQueryCandidatesFn({
					left,
					right,
					origin,
				}),
			)
			.map((item) => ({
				itemId: item.id,
				itemUid: item.item.uid,
				subject: item,
				origin: match(item.location)
					.with(
						{
							scope: "board",
						},
						(location) => location,
					)
					.otherwise(() => origin),
			})),
	} satisfies ResolvedOutcome.Order;
});

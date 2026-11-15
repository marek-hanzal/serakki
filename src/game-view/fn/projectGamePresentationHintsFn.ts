import { match } from "ts-pattern";
import type { captureGamePresentationFactsFn } from "~/game-view/fn/captureGamePresentationFactsFn";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** Resolves cosmetic appearance only from delivered views; unseen transient identities need no actors. */
export const projectGamePresentationHintsFn = ({
	facts,
	previous,
	current,
}: {
	readonly facts: readonly captureGamePresentationFactsFn.Fact[];
	readonly previous: GameViewSchema.Board | null;
	readonly current: GameViewSchema.Board;
}): GameViewSchema.Hint[] => {
	if (previous === null || previous.boardEpoch !== current.boardEpoch || facts.length > 128)
		return [];
	const readAppearanceFn = (itemId: RuntimeIdSchema.Type, itemUid: IdSchema.Type) => {
		const actor =
			previous.actors.find((actor) => actor.id === itemId && actor.itemUid === itemUid) ??
			current.actors.find((actor) => actor.id === itemId && actor.itemUid === itemUid);
		return actor === undefined
			? undefined
			: {
					itemUid,
					materialUid: actor.materialUid,
				};
	};
	const hints: GameViewSchema.Hint[] = [];
	for (const fact of facts) {
		if (fact.space !== current.space) continue;
		const hint = match(fact)
			.returnType<GameViewSchema.Hint | undefined>()
			.with(
				{
					kind: "audio",
				},
				{
					kind: "production-started",
				},
				(fact) => fact,
			)
			.with(
				{
					kind: "material-consumed",
				},
				({ sourceItemUid, ...hint }) => {
					if (
						previous.space !== current.space ||
						!previous.actors.some(
							(actor) =>
								actor.id === hint.sourceItemId && actor.itemUid === sourceItemUid,
						) ||
						current.actors.some(({ id }) => id === hint.sourceItemId) ||
						!current.actors.some(({ id }) => id === hint.ownerItemId)
					)
						return undefined;
					return hint;
				},
			)
			.with(
				{
					kind: "move-contact",
				},
				(fact) => {
					const source = readAppearanceFn(fact.source.itemId, fact.source.itemUid);
					const target = readAppearanceFn(fact.target.itemId, fact.target.itemUid);
					if (source === undefined || target === undefined) return undefined;
					return {
						kind: "move-contact",
						sequence: fact.sequence,
						space: fact.space,
						source: {
							itemId: fact.source.itemId,
							appearance: source,
							location: fact.source.location,
						},
						target: {
							itemId: fact.target.itemId,
							appearance: target,
							location: fact.target.location,
						},
					};
				},
			)
			.with(
				{
					kind: "placement-origin",
				},
				(fact) => {
					const actor = current.actors.find(
						(actor) =>
							actor.id === fact.item.itemId &&
							actor.itemUid === fact.item.itemUid &&
							actor.position.x === fact.item.location.position.x &&
							actor.position.y === fact.item.location.position.y,
					);
					if (actor === undefined) return undefined;
					const origin = fact.origin;
					const originVisible =
						origin !== undefined &&
						origin.location.space === current.space &&
						(previous.actors.some(({ id }) => id === origin.itemId) ||
							current.actors.some(({ id }) => id === origin.itemId));
					return {
						kind: "placement-origin",
						sequence: fact.sequence,
						space: fact.space,
						item: {
							itemId: actor.id,
							appearance: {
								itemUid: actor.itemUid,
								materialUid: actor.materialUid,
							},
							location: fact.item.location,
						},
						...(originVisible
							? {
									origin,
								}
							: {}),
					};
				},
			)
			.exhaustive();
		if (hint !== undefined) hints.push(hint);
	}
	return hints;
};

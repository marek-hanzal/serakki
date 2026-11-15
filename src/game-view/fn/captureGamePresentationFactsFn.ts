import { match } from "ts-pattern";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace captureGamePresentationFactsFn {
	interface ItemLocation {
		readonly itemId: RuntimeIdSchema.Type;
		readonly itemUid: IdSchema.Type;
		readonly location: BoardLocationSchema.Type;
	}
	export type Fact =
		| {
				readonly kind: "move-contact";
				readonly sequence: number;
				readonly space: RuntimeIdSchema.Type;
				readonly source: ItemLocation;
				readonly target: ItemLocation;
		  }
		| {
				readonly kind: "placement-origin";
				readonly sequence: number;
				readonly space: RuntimeIdSchema.Type;
				readonly item: ItemLocation;
				readonly origin?: {
					readonly itemId: RuntimeIdSchema.Type;
					readonly location: BoardLocationSchema.Type;
				};
		  }
		| Extract<
				GameViewSchema.Hint,
				{
					kind: "audio" | "production-started";
				}
		  >
		| (Extract<
				GameViewSchema.Hint,
				{
					kind: "material-consumed";
				}
		  > & {
				readonly sourceItemUid: IdSchema.Type;
		  });
	export interface Result {
		readonly facts: readonly Fact[];
		readonly overflow: boolean;
	}
}

/** Captures at most 128 cosmetic facts, never retained worlds, definitions or evaluated Materials. */
export const captureGamePresentationFactsFn = ({
	transition,
	previous = [],
	detailOwnerItemId,
}: {
	readonly transition: CommittedTransitionSchema.Type;
	readonly previous?: readonly captureGamePresentationFactsFn.Fact[];
	readonly detailOwnerItemId?: RuntimeIdSchema.Type;
}): captureGamePresentationFactsFn.Result => {
	if (previous.length > 128)
		return {
			facts: [],
			overflow: true,
		};
	const facts = [
		...previous,
	];
	let previousLocations: Map<RuntimeIdSchema.Type, BoardLocationSchema.Type> | undefined;
	const readPreviousLocationFn = (itemId: RuntimeIdSchema.Type) => {
		// Ordinary idle commits allocate no world index; one event batch shares this scratch pass.
		if (previousLocations === undefined) {
			previousLocations = new Map();
			for (const item of transition.previousRuntime?.items ?? []) {
				previousLocations.set(item.id, item.location);
			}
		}
		return previousLocations.get(itemId);
	};
	for (const event of transition.events) {
		const fact = match(event)
			.returnType<captureGamePresentationFactsFn.Fact | undefined>()
			.with(
				{
					type: "job:started",
				},
				(event) =>
					event.ownerItemId === detailOwnerItemId
						? {
								kind: "production-started",
								sequence: transition.sequence,
								space: event.space,
								ownerItemId: event.ownerItemId,
								productionUid: event.productionUid,
							}
						: undefined,
			)
			.with(
				{
					type: "item:consumed",
				},
				(event) => ({
					kind: "material-consumed",
					sequence: transition.sequence,
					space: event.space,
					sourceItemId: event.sourceItemId,
					ownerItemId: event.ownerItemId,
					sourceItemUid: event.itemUid,
				}),
			)
			.with(
				{
					type: "item:interacted",
					via: "move",
				},
				(event) => {
					const sourceLocation = readPreviousLocationFn(event.sourceItemId);
					const targetLocation =
						readPreviousLocationFn(event.targetItemId) ?? event.targetLocation;
					if (sourceLocation === undefined || targetLocation === undefined)
						return undefined;
					return {
						kind: "move-contact",
						sequence: transition.sequence,
						space: event.space,
						source: {
							itemId: event.sourceItemId,
							itemUid: event.sourceItemUid,
							location: sourceLocation,
						},
						target: {
							itemId: event.targetItemId,
							itemUid: event.targetItemUid,
							location: targetLocation,
						},
					};
				},
			)
			.with(
				{
					type: "item:spawned",
				},
				{
					type: "item:placed",
				},
				(event) => {
					const originLocation =
						event.originItemId === undefined
							? undefined
							: readPreviousLocationFn(event.originItemId);
					return {
						kind: "placement-origin",
						sequence: transition.sequence,
						space: event.location.space,
						item: {
							itemId: event.itemId,
							itemUid: event.itemUid,
							location: event.location,
						},
						...(event.originItemId === undefined || originLocation === undefined
							? {}
							: {
									origin: {
										itemId: event.originItemId,
										location: originLocation,
									},
								}),
					};
				},
			)
			.otherwise(() => undefined);
		if (fact === undefined || fact.space !== transition.runtime.currentSpace) continue;
		if (facts.length === 128)
			return {
				facts: [],
				overflow: true,
			};
		facts.push(fact);
	}
	for (const cue of readVisibleGameAudioCuesFn(transition)) {
		if (facts.length === 128)
			return {
				facts: [],
				overflow: true,
			};
		facts.push({
			kind: "audio",
			sequence: transition.sequence,
			space: transition.runtime.currentSpace,
			...cue,
		});
	}
	return {
		facts,
		overflow: false,
	};
};

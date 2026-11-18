import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

const sameActorFn = (left: GameViewSchema.Actor, right: GameViewSchema.Actor) =>
	left.id === right.id &&
	left.itemUid === right.itemUid &&
	left.position.x === right.position.x &&
	left.position.y === right.position.y &&
	left.materialUid === right.materialUid &&
	left.running === right.running &&
	left.shortcutAvailable === right.shortcutAvailable &&
	left.progressRatio === right.progressRatio;

// The admitted DTOs are acyclic finite data; nested Detail and environment have one deterministic projector.
type Comparable =
	| GameViewSchema.Detail
	| GameViewSchema.Interaction
	| GameViewSchema.Environment
	| GameViewSchema.NavigationNotice
	| null;
const sameValueFn = (left: Comparable, right: Comparable) =>
	left === right || JSON.stringify(left) === JSON.stringify(right);

const boardChangeFn = (
	previous: GameViewSchema.Board | null,
	current: GameViewSchema.Board | null,
): GameWorkerProtocolSchema.BoardPatch | null | undefined => {
	if (current === null) return previous === null ? undefined : null;
	if (
		previous === null ||
		previous.boardEpoch !== current.boardEpoch ||
		previous.space !== current.space ||
		previous.spaceUid !== current.spaceUid
	)
		return {
			kind: "replace",
			value: current,
		};
	const currentIds = new Set(current.actors.map((actor) => actor.id));
	const remaining = current.actors.values();
	const upsert: GameViewSchema.Actor[] = [];
	const remove: number[] = [];
	for (const old of previous.actors) {
		if (!currentIds.has(old.id)) {
			remove.push(old.id);
			continue;
		}
		// Apply retains survivors in their previous order and appends new actors at the end.
		const actor = remaining.next().value;
		if (actor?.id !== old.id)
			return {
				kind: "replace",
				value: current,
			};
		if (!sameActorFn(old, actor)) upsert.push(actor);
	}
	for (const added of remaining) upsert.push(added);
	const environmentChanged = !sameValueFn(previous.environment, current.environment);
	const navigationNoticeChanged = !sameValueFn(
		previous.navigationNotice,
		current.navigationNotice,
	);
	if (
		upsert.length === 0 &&
		remove.length === 0 &&
		!environmentChanged &&
		!navigationNoticeChanged
	)
		return undefined;
	return {
		kind: "patch",
		boardEpoch: current.boardEpoch,
		...(upsert.length === 0 && remove.length === 0
			? {}
			: {
					actors: {
						upsert,
						remove,
					},
				}),
		...(environmentChanged
			? {
					environment: current.environment,
				}
			: {}),
		...(navigationNoticeChanged
			? {
					navigationNotice: current.navigationNotice,
				}
			: {}),
	};
};

/** Computes one bounded publication against the last acknowledged projection, never against unsent commits. */
export const createGameViewFrameFn = ({
	previous,
	view,
	session,
	publicationId,
	viewRevision,
	throughSequence,
	simulationStep,
	reset,
	liveCurrentSpaceChanged = null,
}: {
	readonly previous: GameWorkerClient.View | null;
	readonly view: GameViewSchema.Type;
	readonly session: GameWorkerProtocolSchema.Session;
	readonly publicationId: number;
	readonly viewRevision: number;
	readonly throughSequence: number;
	readonly simulationStep: number;
	readonly reset: boolean;
	readonly liveCurrentSpaceChanged?: GameWorkerProtocolSchema.Frame["liveCurrentSpaceChanged"];
}): GameWorkerProtocolSchema.Frame => {
	const base = {
		publicationId,
		viewRevision,
		throughSequence,
		simulationStep,
		session,
		presentation: reset ? ("reset" as const) : ("continue" as const),
		liveCurrentSpaceChanged,
		hints: reset ? [] : view.hints,
	};
	if (previous === null)
		return {
			...base,
			mode: "snapshot",
			board: view.board,
			detail: view.detail,
			interaction: view.interaction,
		};
	const board = boardChangeFn(previous.view.board, view.board);
	return {
		...base,
		mode: "update",
		basePublicationId: previous.publicationId,
		...(board === undefined
			? {}
			: {
					board,
				}),
		...(sameValueFn(previous.view.detail, view.detail)
			? {}
			: {
					detail: view.detail,
				}),
		...(sameValueFn(previous.view.interaction, view.interaction)
			? {}
			: {
					interaction: view.interaction,
				}),
	};
};

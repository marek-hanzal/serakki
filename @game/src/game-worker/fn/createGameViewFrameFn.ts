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
	left.jobProgress?.remainingMs === right.jobProgress?.remainingMs &&
	left.jobProgress?.durationMs === right.jobProgress?.durationMs;

// The admitted DTOs are acyclic finite data; nested Detail and environment have one deterministic projector.
type Comparable =
	| GameViewSchema.Detail
	| GameViewSchema.Interaction
	| GameViewSchema.Environment
	| GameViewSchema.NavigationNotice
	| GameWorkerProtocolSchema.Session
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
	let currentIds: Set<number> | undefined;
	let index = 0;
	const upsert: GameViewSchema.Actor[] = [];
	const remove: number[] = [];
	for (const old of previous.actors) {
		const actor = current.actors[index];
		if (actor?.id !== old.id) {
			// Only an order mismatch needs to distinguish a removal from a surviving actor that moved.
			currentIds ??= new Set(current.actors.map((entry) => entry.id));
			if (currentIds.has(old.id))
				return {
					kind: "replace",
					value: current,
				};
			remove.push(old.id);
			continue;
		}
		if (!sameActorFn(old, actor)) upsert.push(actor);
		index += 1;
	}
	for (; index < current.actors.length; index += 1) upsert.push(current.actors[index]);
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
		presentation: reset ? ("reset" as const) : ("continue" as const),
		liveCurrentSpaceChanged,
		hints: reset ? [] : view.hints,
	};
	if (previous === null)
		return {
			...base,
			mode: "snapshot",
			session,
			board: view.board,
			detail: view.detail,
			interaction: view.interaction,
		};
	const board = boardChangeFn(previous.view.board, view.board);
	return {
		...base,
		mode: "update",
		basePublicationId: previous.publicationId,
		// An ordinary Tick changes only the pinned world clock. All other fields
		// use their complete session value whenever they differ from this exact base.
		session:
			previous.session.timeOfDayMs !== session.timeOfDayMs &&
			previous.session.statusRevision === session.statusRevision &&
			sameValueFn(
				{
					...previous.session,
					timeOfDayMs: session.timeOfDayMs,
				},
				session,
			)
				? session.timeOfDayMs
				: session,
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

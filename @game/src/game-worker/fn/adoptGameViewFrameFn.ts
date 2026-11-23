import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

// Frames are acyclic plain data admitted by the protocol schema.
const isSameFn = (left: unknown, right: unknown): boolean => {
	if (Object.is(left, right)) return true;
	if (typeof left !== "object" || typeof right !== "object" || left === null || right === null)
		return false;
	if (Array.isArray(left) || Array.isArray(right))
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((value, index) => isSameFn(value, right[index]))
		);
	const entries = Object.entries(left);
	return (
		entries.length === Object.keys(right).length &&
		entries.every(
			([key, value]) => Object.hasOwn(right, key) && isSameFn(value, Reflect.get(right, key)),
		)
	);
};

const keepFn = <Value>(previous: Value, next: Value) =>
	isSameFn(previous, next) ? previous : next;

// A new Board epoch or Space shares no actor identity with the old Board.
const isSameBoardEpochFn = (previous: GameViewSchema.Board, next: GameViewSchema.Board) =>
	previous.boardEpoch === next.boardEpoch &&
	previous.space === next.space &&
	previous.spaceUid === next.spaceUid;

const adoptBoardFn = (
	previous: GameViewSchema.Board | null,
	next: GameViewSchema.Board | null,
) => {
	if (previous === null || next === null || !isSameBoardEpochFn(previous, next)) return next;
	let previousById: ReadonlyMap<number, GameViewSchema.Actor> | undefined;
	// Order is stable between commits, so the index match avoids building the ID map.
	const readPreviousFn = (actor: GameViewSchema.Actor, index: number) => {
		const candidate = previous.actors[index];
		if (candidate?.id === actor.id) return candidate;
		previousById ??= new Map(
			previous.actors.map((entry) => [
				entry.id,
				entry,
			]),
		);
		return previousById.get(actor.id);
	};
	const actors = next.actors.map((actor, index) => {
		const candidate = readPreviousFn(actor, index);
		return candidate !== undefined && isSameFn(candidate, actor) ? candidate : actor;
	});
	const board = {
		...next,
		actors:
			actors.length === previous.actors.length &&
			actors.every((actor, index) => actor === previous.actors[index])
				? previous.actors
				: actors,
		environment: keepFn(previous.environment, next.environment),
		navigationNotice: keepFn(previous.navigationNotice, next.navigationNotice),
	};
	return board.actors === previous.actors &&
		board.environment === previous.environment &&
		board.navigationNotice === previous.navigationNotice
		? previous
		: board;
};

/**
 * Adopts one complete Worker snapshot into the client cache. Structurally unchanged
 * actors, the actor array, Board, Detail and interaction keep their previous object,
 * because Board hydration and Detail selectors compare by reference.
 */
export const adoptGameViewFrameFn = ({
	previous,
	frame,
}: {
	readonly previous: GameWorkerClient.View | undefined;
	readonly frame: GameWorkerProtocolSchema.Frame;
}): GameWorkerClient.View => ({
	publicationId: frame.publicationId,
	viewRevision: frame.viewRevision,
	throughSequence: frame.throughSequence,
	simulationStep: frame.simulationStep,
	session: frame.session,
	presentation: frame.presentation,
	liveCurrentSpaceChanged: frame.liveCurrentSpaceChanged,
	view: {
		board: adoptBoardFn(previous?.view.board ?? null, frame.board),
		detail: keepFn(previous?.view.detail ?? null, frame.detail),
		interaction: keepFn(previous?.view.interaction ?? null, frame.interaction),
		hints: frame.hints,
	},
});

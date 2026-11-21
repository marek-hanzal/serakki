import { vi } from "vitest";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

let nextSessionId = 0;

export const createDetailProjectionFn = (
	itemUid: IdSchema.Type,
	itemId: RuntimeIdSchema.Type,
	materialUid: IdSchema.Type = 2,
): GameViewSchema.Detail => ({
	watchId: 1,
	lines: [],
	target: {
		kind: "live",
		itemId,
		itemUid,
		location: {
			space: 1,
			position: {
				x: 0,
				y: 0,
			},
		},
	},
	materialUid,
	counters: [],
	actionLine: null,
	canMake: false,
});

/** Scripted wire values for UI proof. This fixture evaluates no gameplay and exposes no Runtime. */
export const createGameWorkerClientFixture = ({
	itemUid = 1,
	materialUid = 2,
}: {
	readonly itemUid?: IdSchema.Type;
	readonly materialUid?: IdSchema.Type;
} = {}) => {
	const viewListeners = new Set<() => void>();
	const statusListeners = new Set<() => void>();
	let status: GameWorkerProtocolSchema.Session = {
		statusRevision: 0,
		lifecycle: "active",
		playback: {
			revision: 0,
			mode: "automatic",
			paused: true,
			running: false,
			speedMultiplier: 1,
		},
		persistence: {
			enabled: false,
			dirty: false,
			writePending: false,
			durableThroughSequence: null,
		},
		timeOfDayMs: 0,
		currentSpace: 1,
		currentSpaceUid: 3,
		currentPlaylistUid: null,
		entrySeen: false,
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
	};
	let view: GameWorkerClient.View = {
		publicationId: 0,
		viewRevision: 0,
		throughSequence: 0,
		simulationStep: 0,
		session: status,
		presentation: "reset",
		liveCurrentSpaceChanged: null,
		view: {
			board: null,
			detail: null,
			interaction: null,
			hints: [],
		},
	};
	let watchId = 0;
	const publishViewFn = (
		next: GameViewSchema.Type,
		presentation: GameWorkerClient.View["presentation"] = "continue",
	) => {
		view = {
			...view,
			publicationId: view.publicationId + 1,
			throughSequence: view.throughSequence + 1,
			presentation,
			liveCurrentSpaceChanged: null,
			view: next,
		};
		for (const listenerFn of viewListeners) listenerFn();
	};
	const publishDetailFn = (detail: GameViewSchema.Detail | null) =>
		publishViewFn({
			...view.view,
			detail,
		});
	const publishStatusFn = (next: GameWorkerProtocolSchema.Session) => {
		status = next;
		view = {
			...view,
			session: next,
		};
		for (const listenerFn of statusListeners) listenerFn();
	};
	const client: GameWorkerClient = {
		sessionId: `test-session-${++nextSessionId}`,
		requestFn: () => Promise.reject(new Error("Unexpected test Worker request.")),
		getViewFn: () => view,
		getBoardObservationRevisionFn: () => 0,
		getStatusFn: () => status,
		getFatalErrorFn: () => null,
		subscribeViewFn: (listenerFn) => {
			viewListeners.add(listenerFn);
			return () => {
				viewListeners.delete(listenerFn);
			};
		},
		subscribeStatusFn: (listenerFn) => {
			statusListeners.add(listenerFn);
			return () => {
				statusListeners.delete(listenerFn);
			};
		},
		subscribeFatalErrorFn: () => () => undefined,
		observeBoardFn: () => () => undefined,
		observeDetailFn: (target) => {
			const currentWatchId = ++watchId;
			const detail = {
				...createDetailProjectionFn(itemUid, target.itemId, materialUid),
				watchId: currentWatchId,
			};
			publishDetailFn(detail);
			return {
				watchId: currentWatchId,
				ready: Promise.resolve(detail),
				closeFn: () => {
					if (watchId === currentWatchId) publishDetailFn(null);
				},
			};
		},
		allocateInteractionIdFn: () => 1,
		setInteractionTargetFn: () => undefined,
		setPauseReasonFn: vi.fn(() => Promise.resolve()),
		setSimulationModeFn: vi.fn(() => Promise.resolve()),
		failStopFn: vi.fn(),
		closeFn: vi.fn(() => Promise.resolve()),
	};
	const requestFn = vi.spyOn(client, "requestFn");
	return {
		client,
		requestFn,
		publishViewFn,
		publishDetailFn,
		publishStatusFn,
	};
};

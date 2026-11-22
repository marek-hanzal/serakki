import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

let nextSessionId = 0;

/** Scripted wire values for UI proof. This fixture evaluates no gameplay and exposes no Runtime. */
export const createGameWorkerClientFixture = () => {
	const viewListeners = new Set<() => void>();
	const status: GameWorkerProtocolSchema.Session = {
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
	const publishDetailFn = (detail: GameViewSchema.Detail | null) => {
		view = {
			...view,
			publicationId: view.publicationId + 1,
			throughSequence: view.throughSequence + 1,
			presentation: "continue",
			liveCurrentSpaceChanged: null,
			view: {
				...view.view,
				detail,
			},
		};
		for (const listenerFn of viewListeners) listenerFn();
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
		subscribeStatusFn: () => () => undefined,
		subscribeFatalErrorFn: () => () => undefined,
		observeBoardFn: () => () => undefined,
		observeDetailFn: (target) => {
			const currentWatchId = ++watchId;
			const detail: GameViewSchema.Detail = {
				watchId: currentWatchId,
				lines: [],
				target: {
					kind: "live",
					itemId: target.itemId,
					itemUid: 1,
					location: {
						space: 1,
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				materialUid: 2,
				counters: [],
				actionLine: null,
				canMake: false,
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
		setPauseReasonFn: () => Promise.resolve(),
		setSimulationModeFn: () => Promise.resolve(),
		failStopFn: () => undefined,
		closeFn: () => Promise.resolve(),
	};
	return {
		client,
	};
};

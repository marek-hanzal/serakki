import { vi } from "vitest";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

let nextSessionId = 0;

export const createDetailProjectionFn = (
	itemUid: string,
	itemId?: string,
): GameViewSchema.Detail => ({
	watchId: 1,
	target:
		itemId === undefined
			? {
					kind: "definition",
					itemUid,
				}
			: {
					kind: "live",
					itemId,
					itemUid,
				},
	materialUid: `art:${itemUid}`,
	counters: [],
	defaultExecutionUid: null,
	defaultLine: null,
	canMake: false,
	lines: [],
	detachedJobs: [],
	reactions: [],
});

/** Scripted wire values for UI proof. This fixture evaluates no gameplay and exposes no Runtime. */
export const createGameWorkerClientFixture = ({
	itemUid = "item",
}: {
	readonly itemUid?: string;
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
		worldTime: 0,
		currentSpace: "space",
		currentSpaceUid: "space",
		currentPlaylistUid: null,
		simpleMode: false,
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
		contentKey: "test-content",
		limits: {
			maxViewHz: 30,
			maxPendingRequests: 64,
			maxPresentationHints: 128,
		},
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
				...createDetailProjectionFn(
					target.kind === "definition" ? target.itemUid : itemUid,
					target.kind === "instance" ? target.itemId : undefined,
				),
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
		waitForSequenceFn: () => Promise.resolve("applied"),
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

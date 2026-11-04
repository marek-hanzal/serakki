import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { vi } from "vitest";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";

let currentSpace: string | undefined;
let boardEpoch = 0;
export const transition = (sequence: number, space: string, reset = false): GameSceneFrame => {
	if (currentSpace !== space || reset) boardEpoch += 1;
	currentSpace = space;
	return {
		publicationId: sequence,
		throughSequence: sequence,
		simulationStep: 0,
		worldTime: 720,
		presentation: "continue",
		hints: [],
		board: {
			boardEpoch,
			navigationNotice: null,
			space,
			spaceUid: space,
			actors: [],
			deliveries: [],
			environment: {
				atmosphereUid: null,
				assignmentRevision: 0,
			},
		},
	};
};

export const deferred = () => {
	let resolve = () => undefined;
	let reject = (_cause: unknown): void => undefined;
	const promise = new Promise<void>((resolveFn, rejectFn) => {
		resolve = () => {
			resolveFn();
			return undefined;
		};
		reject = rejectFn;
	});
	return {
		promise,
		resolve,
		reject,
	};
};

export const harness = () => {
	currentSpace = undefined;
	boardEpoch = 0;
	let latest = transition(
		0,
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	const applied: string[] = [];
	const applyFn = vi.fn((snapshot: GameSceneFrame, mode: string) => {
		applied.push(`${snapshot.throughSequence}:${snapshot.board.space}:${mode}`);
	});
	const blocked: boolean[] = [];
	const renderFn = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
	const failureFn = vi.fn();
	const host = document.createElement("div");
	const requests: Array<{
		finishFn: () => void;
		cancelFn: () => void;
	}> = [];
	const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	Object.defineProperty(document, "activeViewTransition", {
		configurable: true,
		value: null,
	});
	Object.defineProperty(host, "animate", {
		configurable: true,
		value: vi.fn(() => {
			const completion = deferred();
			const finishFn = vi.fn(completion.resolve);
			const cancelFn = vi.fn(() =>
				completion.reject(new DOMException("Cancelled", "AbortError")),
			);
			requests.push({
				finishFn,
				cancelFn,
			});
			return {
				finished: completion.promise,
				finish: finishFn,
				cancel: cancelFn,
			};
		}),
	});
	const presenter = Effect.runSync(
		createBoardTransitionPresenterFx({
			host,
			applyTransitionFn: applyFn,
			initialTransition: latest,
			readLatestTransitionFn: () => latest,
			renderBoardFn: renderFn,
			reportCriticalFailureFn: failureFn,
			setInteractionBlockedFn: (value) => blocked.push(value),
		}),
	);
	return {
		applied,
		applyFn,
		blocked,
		renderFn,
		failureFn,
		host,
		requests,
		presenter,
		hideFn: () => {
			hidden.mockReturnValue(true);
			document.dispatchEvent(new Event("visibilitychange"));
		},
		publishFn: (snapshot: GameSceneFrame) => {
			latest = snapshot;
		},
		presentFn: (snapshot: GameSceneFrame) => {
			latest = snapshot;
			presenter.presentFn(snapshot);
		},
		settledFn: () => Effect.runSync(presenter.isSettledFx),
	};
};

export const drainFn = async () => {
	for (let turn = 0; turn < 40; turn++) await Promise.resolve();
};

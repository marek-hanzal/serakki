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
	const requests: Array<{
		updateFn: () => Promise<void>;
		finishFn: () => void;
		skipFn: () => void;
	}> = [];
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	vi.stubGlobal("CSS", {
		supports: () => true,
	});
	Object.defineProperty(document, "activeViewTransition", {
		configurable: true,
		value: null,
	});
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: vi.fn((options: StartViewTransitionOptions): ViewTransition => {
			const ready = deferred();
			const updated = deferred();
			const animation = deferred();
			const native: ViewTransition = {
				ready: ready.promise,
				updateCallbackDone: updated.promise,
				finished: Promise.all([
					updated.promise,
					animation.promise,
				]).then(() => undefined),
				types: new Set(options.types),
				skipTransition: () => {
					ready.reject(new DOMException("Skipped", "AbortError"));
					animation.resolve();
				},
			};
			requests.push({
				updateFn: async () => {
					try {
						await options.update?.();
						updated.resolve();
						ready.resolve();
					} catch (cause) {
						updated.reject(cause);
						ready.reject(cause);
					}
				},
				finishFn: () => animation.resolve(),
				skipFn: () => native.skipTransition(),
			});
			return native;
		}),
	});
	const presenter = Effect.runSync(
		createBoardTransitionPresenterFx({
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
		requests,
		presenter,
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
	for (let turn = 0; turn < 8; turn++) await Promise.resolve();
};

import { Effect } from "effect";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import type { SpaceInstanceSchema } from "~/space/schema/SpaceInstanceSchema";
import { expect, vi } from "vitest";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";

const allocator = Effect.runSync(makeRuntimeIdAllocatorFx());
// This presenter fixture issues concrete wire handles without constructing a gameplay world.
export const rooms = {
	home: {
		id: Effect.runSync(allocator.issue),
		activeDef: 101,
	},
	remote: {
		id: Effect.runSync(allocator.issue),
		activeDef: 102,
	},
	room2: {
		id: Effect.runSync(allocator.issue),
		activeDef: 103,
	},
	room3: {
		id: Effect.runSync(allocator.issue),
		activeDef: 104,
	},
} as const;
let currentSpace: number | undefined;
let boardEpoch = 0;
export const transition = (
	sequence: number,
	room: Pick<SpaceInstanceSchema.Type, "id" | "activeDef">,
	reset = false,
): GameSceneFrame => {
	const space = room.id;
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
			spaceUid: room.activeDef,
			actors: [],
			environment: {
				atmosphereUid: null,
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

export const harness = (initialReveal: boolean) => {
	currentSpace = undefined;
	boardEpoch = 0;
	let latest = transition(0, rooms.home);
	const applied: string[] = [];
	const applyFn = vi.fn((snapshot: GameSceneFrame, mode: string) => {
		applied.push(`${snapshot.throughSequence}:${snapshot.board.space}:${mode}`);
	});
	const blocked: boolean[] = [];
	const loading: boolean[] = [];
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
			initialReveal,
			host,
			applyTransitionFn: applyFn,
			initialTransition: latest,
			readLatestTransitionFn: () => latest,
			resumeFramesFx: Effect.void,
			prepareBoardFx: Effect.tryPromise({
				try: renderFn,
				catch: (cause) => cause,
			}),
			setLoadingFx: (value) =>
				Effect.sync(() => {
					loading.push(value);
				}),
			reportCriticalFailureFn: failureFn,
			setInteractionBlockedFn: (value) => blocked.push(value),
		}),
	);
	return {
		applied,
		applyFn,
		blocked,
		loading,
		renderFn,
		failureFn,
		host,
		requests,
		presenter,
		readLatestFn: () => latest,
		hideFn: () => {
			hidden.mockReturnValue(true);
			document.dispatchEvent(new Event("visibilitychange"));
		},
		presentFn: (snapshot: GameSceneFrame) => {
			latest = snapshot;
			presenter.presentFn(snapshot);
		},
		settledFn: () => Effect.runSync(presenter.isSettledFx),
	};
};

export const readyHarness = async () => {
	const scene = harness(false);
	expect(scene.loading[0]).toBe(true);
	expect(scene.settledFn()).toBe(false);
	await vi.waitFor(() => {
		expect(scene.settledFn()).toBe(true);
		expect(scene.loading.at(-1)).toBe(false);
	});
	expect(scene.requests).toEqual([]);
	expect(scene.renderFn).toHaveBeenCalledOnce();
	expect(scene.blocked).toEqual([
		true,
		false,
	]);
	expect(scene.host.style.opacity).toBe("");
	scene.blocked.length = 0;
	scene.loading.length = 0;
	scene.renderFn.mockClear();
	return scene;
};

export const drainFn = async () => {
	for (let turn = 0; turn < 5; turn++) {
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		for (let micro = 0; micro < 10; micro++) await Promise.resolve();
	}
};

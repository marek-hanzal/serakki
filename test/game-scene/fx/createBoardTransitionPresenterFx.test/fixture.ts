import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { vi } from "vitest";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";

export const transition = (
	sequence: number,
	currentSpace: string,
	reset = false,
): CommittedTransitionSchema.Type => ({
	sequence,
	previousRuntime: null,
	events: reset
		? [
				{
					type: "space:reset",
					space: currentSpace,
					spaceUid: "new",
				},
			]
		: [],
	runtime: {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace,
		defaultProductionByOwnerItemId: {},
		items: [],
		jobs: [],
		jobQueue: [],
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
	},
});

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
	let latest = transition(
		0,
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	const applied: string[] = [];
	const applyFn = vi.fn((snapshot: CommittedTransitionSchema.Type, mode: string) => {
		applied.push(`${snapshot.sequence}:${snapshot.runtime.currentSpace}:${mode}`);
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
		publishFn: (snapshot: CommittedTransitionSchema.Type) => {
			latest = snapshot;
		},
		presentFn: (snapshot: CommittedTransitionSchema.Type) => {
			latest = snapshot;
			presenter.presentFn(snapshot);
		},
		settledFn: () => Effect.runSync(presenter.isSettledFx),
	};
};

export const drainFn = async () => {
	for (let turn = 0; turn < 8; turn++) await Promise.resolve();
};

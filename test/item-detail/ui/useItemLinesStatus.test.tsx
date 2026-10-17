// @vitest-environment jsdom
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useItemLinesStatus } from "~/item-detail/ui/useItemLinesStatus";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => ({
	game: {},
	readQueueFx: vi.fn(),
}));
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));
vi.mock("~/item-detail-read/fx/readItemDetailQueueFx", () => ({
	readItemDetailQueueFx: state.readQueueFx,
}));

it("projects current job and request identities during continuous work and drops the previous owner", async () => {
	vi.useFakeTimers();
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const transition = Atom.make<{
		runtime: {
			jobId?: string;
			requestId?: string;
			remainingMs: number;
		};
	}>({
		runtime: {
			remainingMs: 1000,
		},
	});
	state.game = {
		committedTransitionAtom: transition,
		readFn: Effect.runSyncExit,
	};
	state.readQueueFx.mockImplementation(({ itemId, runtime }) =>
		Effect.succeed({
			kind: "available",
			active:
				runtime.jobId !== undefined && itemId === "owner:a"
					? [
							{
								jobId: runtime.jobId,
								lineUid: "line",
								status: "running",
							},
						]
					: [],
			request:
				runtime.requestId !== undefined && itemId === "owner:a"
					? [
							{
								requestId: runtime.requestId,
								lineUid: "line",
								status: "waiting-inputs",
							},
						]
					: [],
		}),
	);
	const root = createRoot(document.createElement("div"));
	let displayed: readonly {
		state: string;
	}[] = [];
	const Probe = ({ owner }: { owner: string }) => {
		displayed = useItemLinesStatus(owner);
		return null;
	};
	const renderFn = (owner: string) =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Probe owner={owner} />
				</RegistryContext.Provider>,
			),
		);
	const updateFn = (jobId: string | undefined, requestId: string, remainingMs = 1000) =>
		act(async () => {
			registry.set(transition, {
				runtime: {
					jobId,
					requestId,
					remainingMs,
				},
			});
		});
	const advanceFn = (ms: number) =>
		act(async () => {
			await vi.advanceTimersByTimeAsync(ms);
		});
	try {
		await renderFn("owner:a");
		for (let sequence = 1; sequence <= 6; sequence += 1) {
			await updateFn(`job:${sequence}`, `request:${sequence}`, 1000 - sequence * 100);
			await advanceFn(100);
		}
		expect(displayed).toEqual([
			{
				lineUid: "line",
				state: "running",
				queued: 1,
				jobId: "job:6",
				requestId: "request:6",
			},
		]);
		await updateFn(undefined, "request:waiting");
		expect(displayed[0]?.state).toBe("waiting-inputs");
		await renderFn("owner:b");
		expect(displayed).toEqual([]);
		await advanceFn(250);
		expect(displayed).toEqual([]);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		vi.useRealTimers();
	}
});

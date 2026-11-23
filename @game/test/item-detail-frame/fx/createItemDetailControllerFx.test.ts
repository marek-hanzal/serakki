import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createItemDetailControllerFx } from "~/item-detail-frame/fx/createItemDetailControllerFx";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";

const runtimeTarget = () =>
	({
		itemUid: 101,
		watchId: 1,
		itemId: 9001,
	}) satisfies ItemDetailControl.Target;

describe("Item Detail frame controller", () => {
	it("owns generation-safe close settlement", async () => {
		const controller = Effect.runSync(createItemDetailControllerFx());
		expect(Effect.runSync(controller.openTargetFx(runtimeTarget()))).toBe(true);
		const entering = controller.getSnapshotFn();
		if (entering.phase !== "entering") throw new Error("Expected entering state.");
		Effect.runSync(controller.completeEnterFx(entering.generation + 1));
		expect(controller.getSnapshotFn().phase).toBe("entering");
		Effect.runSync(controller.completeEnterFx(entering.generation));

		const close = Effect.runPromise(controller.closeFx());
		await Promise.resolve();
		expect(controller.getSnapshotFn().phase).toBe("exiting");
		Effect.runSync(controller.completeExitFx(entering.generation + 1));
		expect(controller.getSnapshotFn().phase).toBe("exiting");
		Effect.runSync(controller.completeExitFx(entering.generation));
		await close;
		expect(controller.getSnapshotFn()).toEqual({
			phase: "closed",
		});
	});

	it("resolves an outstanding close when reset tears down the presentation owner", async () => {
		const controller = Effect.runSync(createItemDetailControllerFx());
		Effect.runSync(controller.openTargetFx(runtimeTarget()));
		const entering = controller.getSnapshotFn();
		if (entering.phase !== "entering") throw new Error("Expected entering state.");
		Effect.runSync(controller.completeEnterFx(entering.generation));
		const close = Effect.runPromise(controller.closeFx());
		await Promise.resolve();
		Effect.runSync(controller.resetFx);
		await close;
		expect(controller.getSnapshotFn()).toEqual({
			phase: "closed",
		});
		Effect.runSync(controller.openTargetFx(runtimeTarget()));
		const reopened = controller.getSnapshotFn();
		if (reopened.phase !== "entering") throw new Error("Expected reopened state.");
		Effect.runSync(controller.completeEnterFx(entering.generation));
		expect(controller.getSnapshotFn().phase).toBe("entering");
		expect(reopened.generation).toBeGreaterThan(entering.generation);
	});

	it("lets an immediate close preempt a delayed Board-change exit", async () => {
		const controller = Effect.runSync(createItemDetailControllerFx());
		Effect.runSync(controller.openTargetFx(runtimeTarget()));
		const entering = controller.getSnapshotFn();
		if (entering.phase !== "entering") throw new Error("Expected entering state.");
		const delayed = Effect.runPromise(
			controller.closeFx({
				exitDelayMs: 360,
			}),
		);
		await Promise.resolve();
		expect(controller.getSnapshotFn()).toMatchObject({
			phase: "exiting",
			exitDelayMs: 360,
		});
		const immediate = Effect.runPromise(controller.closeFx());
		await Promise.resolve();
		expect(controller.getSnapshotFn()).toMatchObject({
			phase: "exiting",
			exitDelayMs: 0,
		});
		Effect.runSync(controller.completeExitFx(entering.generation));
		await Promise.all([
			delayed,
			immediate,
		]);
	});
});

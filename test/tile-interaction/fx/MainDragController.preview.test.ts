import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
import {
	outboundFn,
	owner,
	runtimeFn,
} from "~test/production-delivery/fx/advanceDeliveriesRuntimeFx.test/fixtures";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { useGameFx } from "~test/support/useGameFx";

import {
	item,
	mountController,
	pointer,
	previewTestState as previewState,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: preview", () => {
	it("invalidates an unchanged empty target after delivery contact releases its canonical lease", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const source = {
					id: item.id,
					revision: item.revision,
					item: inputRuntimeTestConfig.items.water!,
					location: item.location,
				};
				const runtime = runtimeFn([
					source,
					{
						...owner,
						location: sourceLocation(4),
					},
					outboundFn("outbound:water", 1),
				]);
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						runtime,
					] as const),
				);
				const context = yield* Effect.context<GameConfigFx | RuntimeFx>();
				const runSyncFn = Effect.runSyncWith(context);
				const mounted = mountController();
				previewState.readPreviewFn = (command) => runSyncFn(readDropItemPreviewFx(command));
				mounted.setCommandTarget({
					kind: "slot",
					location: sourceLocation(1),
					occupant: null,
				});
				mounted.actorEvents.emit("pointerdown", pointer(10, 20));
				mounted.stage.emit("globalpointermove", pointer(30, 20));
				mounted.flushFrame();
				expect(mounted.dropFeedback.mock.calls.at(-1)?.[1]).toBe("reject");
				expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
					expect.objectContaining({
						type: ItemDragEvent,
						detail: "reject",
					}),
				);
				mounted.stage.emit("globalpointermove", pointer(31, 20));
				mounted.flushFrame();
				expect(previewState.reads).toBe(1);

				yield* modifyRuntimeFx((current) =>
					advanceDeliveriesRuntimeFx(current).pipe(
						Effect.map(
							(advanced) =>
								[
									undefined,
									advanced.runtime,
									advanced.events,
								] as const,
						),
					),
				);
				const advanced = yield* readRuntimeFx();
				expect(advanced.items.find(({ id }) => id === source.id)).toBe(source);
				expect(
					advanced.items.find(({ id }) => id === "outbound:water")?.location.scope,
				).toBe("input");
				for (let refresh = 0; refresh < 3; refresh += 1) {
					yield* mounted.controller.requestRefreshFx;
				}
				expect(previewState.reads).toBe(1);
				mounted.flushFrame();
				expect(previewState.reads).toBe(2);
				expect(mounted.dropFeedback.mock.calls.at(-1)?.[1]).toBe("move");
				expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
					expect.objectContaining({
						type: ItemDragEvent,
						detail: "move",
					}),
				);
				mounted.stage.emit("globalpointermove", pointer(32, 20));
				mounted.flushFrame();
				expect(previewState.reads).toBe(2);
				expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
				yield* mounted.controller.closeFx;
			}).pipe(
				useGameFx({
					config: inputRuntimeTestConfig,
				}),
			),
		);
	});
});

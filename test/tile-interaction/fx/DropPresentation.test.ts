import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { createDropPresentationFx } from "~/tile-interaction/fx/createDropPresentationFx";

describe("drop presentation", () => {
	it("settles only the matching pending generation", () => {
		const allocator = Effect.runSync(makeRuntimeIdAllocatorFx());
		const sourceId = Effect.runSync(allocator.issue),
			retiringId = Effect.runSync(allocator.issue);
		const pending = vi.fn();
		const presentation = Effect.runSync(
			createDropPresentationFx({
				onPendingChangeFn: pending,
			}),
		);
		const first = Effect.runSync(presentation.beginFx(sourceId));
		const second = Effect.runSync(presentation.beginFx(sourceId));
		expect(pending.mock.calls).toEqual([
			[
				true,
			],
		]);
		Effect.runSync(presentation.settleFx(first));
		expect(pending.mock.calls).toEqual([
			[
				true,
			],
		]);
		expect(Effect.runSync(presentation.isPendingActorFx(sourceId))).toBe(true);
		Effect.runSync(presentation.settleFx(second));
		expect(Effect.runSync(presentation.isPendingActorFx(sourceId))).toBe(false);
		expect(pending.mock.calls).toEqual([
			[
				true,
			],
			[
				false,
			],
		]);
		const retiring = Effect.runSync(presentation.beginFx(retiringId));
		Effect.runSync(presentation.closeFx);
		Effect.runSync(presentation.settleFx(retiring));
		Effect.runSync(presentation.closeFx);
		expect(pending.mock.calls).toEqual([
			[
				true,
			],
			[
				false,
			],
			[
				true,
			],
			[
				false,
			],
		]);
	});
});

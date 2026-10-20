import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { resolveLineRunFx } from "~/production-line/fx/resolveLineRunFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import {
	lineRunRuntime,
	lineRunTestConfig,
} from "~test/production-line/support/lineRunTestRuntime";

const resolveFx = (runtime: ReturnType<typeof lineRunRuntime>) => {
	return resolveLineRunFx({
		ownerItemId: "runtime:workshop",
		lineUid: "line:workshop:build",
		runtime,
	}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)));
};

describe("resolveLineRunFx", () => {
	it("applies runtime adjustments after multipliers and clamps the result at zero", () => {
		const adjusted = Effect.runSync(
			resolveFx(
				lineRunRuntime({
					adjuster: true,
					booster: true,
					permit: true,
					water: 3,
				}),
			),
		);
		const clamped = Effect.runSync(
			resolveFx(
				lineRunRuntime({
					adjuster: true,
					booster: true,
					floor: true,
					permit: true,
					water: 3,
				}),
			),
		);

		expect(adjusted.runtimeMs).toBe(100);
		expect(clamped.runtimeMs).toBe(0);
	});

	it("forces nested rule queries to use the explicit snapshot", () => {
		const explicitRuntime = lineRunRuntime({
			water: 3,
		});
		const conflictingOuterRuntime = lineRunRuntime({
			permit: true,
			water: 3,
		});
		const result = Effect.runSync(
			resolveFx(explicitRuntime).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(conflictingOuterRuntime),
				}),
			),
		);

		expect(result).toMatchObject({
			show: false,
			enable: false,
			ready: false,
		});
		expect(result.plan).toBeUndefined();
	});
});

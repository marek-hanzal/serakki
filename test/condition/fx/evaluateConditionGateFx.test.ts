import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { lineRunRuntime, lineRunTestConfig } from "~test/production-job/support/lineRunTestRuntime";

const origin = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;

it("pins both permission and veto to the explicit runtime instead of reading ambient state", () => {
	const runtime = lineRunRuntime({
		permit: true,
	});
	const readFn = vi.fn(() =>
		lineRunRuntime({
			blocker: true,
		}),
	);
	const gate = Effect.runSync(
		evaluateConditionGateFx({
			definitions: lineRunTestConfig.items.workshop,
			origin,
			allow: "condition:blocker",
			veto: "condition:permit",
			runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)),
			Effect.provideService(RuntimeFx, {
				read: Effect.sync(readFn),
			}),
		),
	);
	expect(gate).toMatchObject({
		active: false,
		allow: {
			active: false,
		},
		veto: {
			active: true,
		},
	});
	expect(readFn).not.toHaveBeenCalled();
});

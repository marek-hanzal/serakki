import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { validateStartStateFx } from "~studio/game-config-validation/fx/validateStartStateFx";
import {
	createRootSource,
	createSimpleItem,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { EngineImage } from "~/engine-worker/service/EngineImage";

const tree = 601;
const startTestConfig = createRootSource({
	items: {
		[tree]: createSimpleItem({
			uid: tree,
			title: "Tree",
		}),
	},
}).value;

const provenance = {
	start: "start.json",
	items: {},
};

describe("validateStartStateFx", () => {
	it("fails the host when its engine image is unavailable instead of rejecting the authored game", () => {
		const failure = new Error("Synthetic missing engine image.");
		const exit = Effect.runSyncExit(
			validateStartStateFx({
				config: prepareGameConfigFn(startTestConfig),
				provenance: prepareGameSourceProvenanceFn(provenance),
			}).pipe(
				Effect.provideService(EngineImage, {
					loadFx: Effect.fail(failure),
				}),
			),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(Cause.hasFails(exit.cause)).toBe(false);
			expect(Cause.squash(exit.cause)).toBe(failure);
		}
	});
	it("rejects conflicting board locations", async () => {
		const config = {
			...startTestConfig,
			spaces: [
				{
					atmosphereUid: ValidationTestUids.defaultAtmosphere,
					mask: [],
					uid: 999999,
					title: "Invalid",
					width: 2,
					height: 2,
					board: [
						{
							itemUid: tree,
							x: 0,
							y: 0,
						},
						{
							itemUid: tree,
							x: 0,
							y: 0,
						},
					],
				},
			],
			start: {
				timeOfDayMs: 43_200_000,
				currentSpaceUid: 999999,
				initialSpaceUids: [
					999999,
				],
			},
		};
		const diagnostics = await Effect.runPromise(
			validateStartStateFx({
				config: prepareGameConfigFn(config),
				provenance: prepareGameSourceProvenanceFn(provenance),
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);

		expect(diagnostics).toEqual([
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.StartInvalid,
				failureTag: "RuntimeInvalidError",
				path: [
					"start",
				],
				source: "start.json",
			}),
		]);
	});
});

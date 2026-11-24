// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { AudioProcessingError } from "~studio/audio-processing/error/AudioProcessingError";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { type ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { importStudioResourcesFx } from "~studio/resource-authoring/fx/importStudioResourcesFx";
import { type StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { createTestRendererRuntime } from "~test/support/layer/TestRendererLayer";
const Uids = {
	prepared: 6036,
};
const preparation = vi.hoisted(() => ({
	prepareFx:
		vi.fn<
			(files: ReadonlyArray<File>) => Effect.Effect<ReadonlyArray<File>, AudioProcessingError>
		>(),
}));
// Codec and native decoder proofs live below this orchestration boundary.
vi.mock("~studio/audio-authoring/fx/prepareStudioAudioFilesFx", () => ({
	prepareStudioAudioFilesFx: preparation.prepareFx,
}));
const project: ProjectPayloadSchema.Type = {
	projectId: studioTestConfig.meta.id,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 7,
	config: prepareGameConfigFn(studioTestConfig),
	resources: [],
};
const fixtureFn = () => {
	preparation.prepareFx.mockReset();
	const result = {
		project,
		resourceUids: [
			Uids.prepared,
		],
	};
	const importResourcesFx = vi.fn<StudioResourceFiles.Service["importResourcesFx"]>(() =>
		Effect.succeed(result),
	);
	return {
		...createTestRendererRuntime({
			studioResourceFiles: {
				replaceResourceFx: () =>
					Effect.die("Unexpected visual replacement in an audio import fixture."),
				importResourcesFx,
			},
		}),
		importResourcesFx,
		result,
	};
};
it("dispatches only the prepared audio output files", async () => {
	const fixture = fixtureFn();
	const input = [
		new File(
			[
				"original",
			],
			"source.m4a",
		),
	];
	const output = [
		new File(
			[
				"prepared",
			],
			"source.ogg",
		),
	];
	preparation.prepareFx.mockReturnValue(Effect.succeed(output));
	try {
		expect(
			await fixture.rendererRuntime.runPromise(
				importStudioResourcesFx({
					projectId: project.projectId,
					type: "music",
					files: input,
				}),
			),
		).toBe(fixture.result);
		expect(preparation.prepareFx).toHaveBeenCalledExactlyOnceWith(input);
		expect(fixture.importResourcesFx).toHaveBeenCalledExactlyOnceWith({
			projectId: project.projectId,
			type: "music",
			files: output,
		});
	} finally {
		await fixture.rendererRuntime.dispose();
		fixture.atomRegistry.dispose();
	}
});

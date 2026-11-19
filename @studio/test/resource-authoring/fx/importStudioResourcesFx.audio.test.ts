// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { AudioProcessingError } from "~studio/audio-processing/error/AudioProcessingError";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { type ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { importStudioResourcesFx } from "~studio/resource-authoring/fx/importStudioResourcesFx";
import { type StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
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
	title: studioTestConfig.meta.title,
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
			createResourceFx: () => Effect.die("Unexpected installed Game."),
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

it("waits for the complete prepared audio batch before dispatching only its output files", async () => {
	const fixture = fixtureFn();
	const started = Promise.withResolvers<void>();
	const completed = Promise.withResolvers<ReadonlyArray<File>>();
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
	preparation.prepareFx.mockImplementation(() =>
		Effect.promise(() => {
			started.resolve();
			return completed.promise;
		}),
	);
	const pending = fixture.rendererRuntime.runPromise(
		importStudioResourcesFx({
			projectId: project.projectId,
			type: "music",
			files: input,
		}),
	);
	try {
		await started.promise;
		expect(preparation.prepareFx).toHaveBeenCalledExactlyOnceWith(input);
		expect(fixture.importResourcesFx).not.toHaveBeenCalled();
		completed.resolve(output);
		expect(await pending).toBe(fixture.result);
		expect(fixture.importResourcesFx).toHaveBeenCalledExactlyOnceWith({
			projectId: project.projectId,
			type: "music",
			files: output,
		});
	} finally {
		completed.resolve(output);
		await pending;
		await fixture.rendererRuntime.dispose();
		fixture.atomRegistry.dispose();
	}
});

it("keeps failed audio preparation out of transport and the project projection", async () => {
	const fixture = fixtureFn();
	const cause = new AudioProcessingError({
		message: "The second input could not decode.",
	});
	preparation.prepareFx.mockReturnValue(Effect.fail(cause));
	try {
		await expect(
			fixture.rendererRuntime.runPromise(
				importStudioResourcesFx({
					projectId: project.projectId,
					type: "sfx",
					files: [
						new File(
							[
								"invalid",
							],
							"unreadable.m4a",
						),
					],
				}),
			),
		).rejects.toMatchObject({
			operation: "upsert-resource",
			message: cause.message,
			cause,
		});
		expect(fixture.importResourcesFx).not.toHaveBeenCalled();
		expect(fixture.atomRegistry.get(StudioProjectAtom(project.projectId))).toBeUndefined();
	} finally {
		await fixture.rendererRuntime.dispose();
		fixture.atomRegistry.dispose();
	}
});

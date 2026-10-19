// @vitest-environment jsdom

import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { AudioProcessingError } from "~/audio-processing/error/AudioProcessingError";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";
import type { EditorResourceFilesService } from "~/resource-authoring/service/EditorResourceFiles";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

const preparation = vi.hoisted(() => ({
	prepareFx:
		vi.fn<
			(files: ReadonlyArray<File>) => Effect.Effect<ReadonlyArray<File>, AudioProcessingError>
		>(),
}));

// Codec and native decoder proofs live below this orchestration boundary.
vi.mock("~/audio-authoring/fx/prepareEditorAudioFilesFx", () => ({
	prepareEditorAudioFilesFx: preparation.prepareFx,
}));

const project: ProjectPayloadSchema.Type = {
	projectId: editorTestConfig.meta.id,
	title: editorTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 7,
	config: prepareGameConfigFn(editorTestConfig),
	resources: [],
};

const fixtureFn = () => {
	preparation.prepareFx.mockReset();
	const result = {
		project,
		resourceUids: [
			"prepared",
		],
	};
	const importResourcesFx = vi.fn<EditorResourceFilesService["importResourcesFx"]>(() =>
		Effect.succeed(result),
	);
	return {
		...createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unexpected installed Game."),
			editorResourceFiles: {
				types: [
					"music",
					"sfx",
				],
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
		importEditorResourcesFx({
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
				importEditorResourcesFx({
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
		expect(fixture.atomRegistry.get(EditorProjectAtom(project.projectId))).toBeUndefined();
	} finally {
		await fixture.rendererRuntime.dispose();
		fixture.atomRegistry.dispose();
	}
});

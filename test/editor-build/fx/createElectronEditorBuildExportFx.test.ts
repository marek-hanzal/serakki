import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createElectronEditorBuildExportFx } from "~/editor-build/fx/createElectronEditorBuildExportFx";

afterEach(() => vi.restoreAllMocks());

describe("Editor Build export transport", () => {
	it("asks main to save the exact local Build identity", async () => {
		const saveProjectBuild = vi.fn(async () => ({
			type: "success" as const,
			value: true,
		}));
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				editor: {
					saveProjectBuildFn: saveProjectBuild,
				},
			},
		});

		await Effect.runPromise(
			Effect.runSync(
				createElectronEditorBuildExportFx(() => readTestRendererApiFn().editor),
			).saveArtifactFx({
				projectId: "project",
				version: "1.0",
				size: 2,
				contentHash: "a".repeat(64),
				diagnostics: [],
				revision: 1,
			}),
		);

		expect(saveProjectBuild).toHaveBeenCalledWith({
			projectId: "project",
			expectedRevision: 1,
			contentHash: "a".repeat(64),
		});
	});
});

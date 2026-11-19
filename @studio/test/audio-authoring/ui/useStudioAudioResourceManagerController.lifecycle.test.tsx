// @vitest-environment jsdom

// These tests own picker admission and settlement; byte decoding has its own boundary proofs.
vi.mock("~studio/audio-authoring/fx/prepareStudioAudioFilesFx", async () => {
	const { Effect } = await import("effect");
	return {
		prepareStudioAudioFilesFx: (files: ReadonlyArray<File>) => Effect.succeed(files),
	};
});

import { Effect } from "effect";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import {
	failure,
	importedFn,
	mountFn,
} from "./useStudioAudioResourceManagerController.lifecycle.test/fixture";
const Uids = {
	bell: 6014,
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("keeps a retired Music import failure out of the successor SFX library and accepts its own import", async () => {
	const fixture = await mountFn("music");
	try {
		await fixture.importFn();
		await fixture.navigateFn("audio-import-one");
		expect(fixture.readFn().type).toBe("sfx");
		expect(fixture.readFn().importPending).toBe(false);
		expect(fixture.readFn().importError).toBeUndefined();
		await fixture.finishFn(0, failure);
		expect(fixture.readFn().importPending).toBe(false);
		expect(fixture.readFn().importError).toBeUndefined();
		await fixture.importFn();
		await vi.waitFor(() => expect(fixture.imports).toHaveLength(2));
		expect(fixture.imports.map(({ request }) => request.type)).toEqual([
			"music",
			"sfx",
		]);
		const project = fixture.projects.get("audio-import-one");
		if (project === undefined) throw new Error("Missing import project.");
		await fixture.finishFn(1, {
			type: "success",
			value: {
				project: serializeProjectFn(importedFn(project)),
				resourceUids: [
					Uids.bell,
				],
			},
		});
		expect(fixture.readFn().importPending).toBe(false);
		expect(fixture.readFn().importError).toBeUndefined();
		expect(fixture.readFn().resources.map(({ uid }) => uid)).toEqual([
			Uids.bell,
		]);
	} finally {
		await fixture.cleanupFn();
	}
});

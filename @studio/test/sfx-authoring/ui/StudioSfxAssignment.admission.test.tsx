// @vitest-environment jsdom

// These tests own picker admission and settlement; byte decoding has its own boundary proofs.
vi.mock("~studio/audio-authoring/fx/prepareStudioAudioFilesFx", async () => {
	const { Effect } = await import("effect");
	return {
		prepareStudioAudioFilesFx: (files: ReadonlyArray<File>) => Effect.succeed(files),
	};
});

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
	mountFn,
	observeFn,
	readFn,
	selectionFn,
} from "./StudioSfxAssignment.lifecycle.test/fixture";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
const Uids = {
	unusedSfx: 6047,
};

vi.mock("~studio/sfx-authoring/ui/useStudioSfxManagerController", async (original) => {
	const actual =
		await original<typeof import("~studio/sfx-authoring/ui/useStudioSfxManagerController")>();
	return {
		useStudioSfxManagerController: () => observeFn(actual.useStudioSfxManagerController()),
	};
});
let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
it("does not admit assignment in the tick an import starts", async () => {
	const gate = Promise.withResolvers<void>();
	fixture = await mountFn({
		importGateFn: () => gate.promise,
	});
	const f = fixture;
	const old = readFn();
	const input = f.host.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw Error("Missing file input.");
	try {
		await act(async () => {
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
			old.assignResourceFn("job:started", Uids.unusedSfx);
		});
		await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
	} finally {
		await act(async () => gate.resolve());
	}
	// A wrongly admitted save would queue behind the import's write permit and commit only now.
	await act(async () => f.drainFn());
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});

it("blocks import in the tick an assignment starts", async () => {
	fixture = await mountFn();
	const f = fixture;
	const old = readFn();
	const commitFn = f.replaceConfigFn.getMockImplementation();
	if (!commitFn) throw Error("Missing commit.");
	const gate = Promise.withResolvers<void>();
	f.replaceConfigFn.mockImplementationOnce(async (request: saveProjectConfigFx.Props) => {
		await gate.promise;
		return commitFn(request);
	});
	const input = f.host.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw Error("Missing picker.");
	try {
		await act(async () => {
			old.assignResourceFn("job:started", Uids.unusedSfx);
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
		});
		await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
		expect(f.importResourcesFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await f.drainFn();
		});
	}
});

// @vitest-environment jsdom

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { useEditorAudioResourceManagerController } from "~/audio-authoring/ui/useEditorAudioResourceManagerController";
import type { useEditorSfxManagerController } from "~/sfx-authoring/ui/useEditorSfxManagerController";
import { AudioStub } from "~test/audio-authoring/ui/useEditorAudioPreview.test/AudioStub";
import {
	createFixtureFn,
	selectionFn,
} from "~test/resource-authoring/ui/EditorVisualCatalog.shortcuts.test/fixture";

const controllers = vi.hoisted(
	(): {
		music?: useEditorAudioResourceManagerController.Output;
		sfx?: useEditorAudioResourceManagerController.Output;
		assignment?: useEditorSfxManagerController.Output;
	} => ({}),
);
vi.mock("~/audio-authoring/ui/useEditorAudioResourceManagerController", async (original) => {
	const actual =
		await original<
			typeof import("~/audio-authoring/ui/useEditorAudioResourceManagerController")
		>();
	return {
		useEditorAudioResourceManagerController: (
			props: useEditorAudioResourceManagerController.Props,
		) => {
			const controller = actual.useEditorAudioResourceManagerController(props);
			controllers[props.type] = controller;
			return controller;
		},
	};
});
vi.mock("~/sfx-authoring/ui/useEditorSfxManagerController", async (original) => {
	const actual =
		await original<typeof import("~/sfx-authoring/ui/useEditorSfxManagerController")>();
	return {
		useEditorSfxManagerController: () => {
			controllers.assignment = actual.useEditorSfxManagerController();
			return controllers.assignment;
		},
	};
});
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
beforeEach(() => {
	AudioStub.instances = [];
	AudioStub.initialDuration = 120;
	AudioStub.initialPlayResult = undefined;
	vi.stubGlobal("Audio", AudioStub);
});
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	delete controllers.music;
	delete controllers.sfx;
	delete controllers.assignment;
	vi.restoreAllMocks();
});
const inputFn = () => {
	const input = fixture?.host.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error("Missing picker input.");
	return input;
};

describe.each([
	"music",
	"sfx",
] as const)("%s picker admission", (family) => {
	const path = `/desktop/studio/visual-a/${family}`;
	const readFn = () => {
		const value = controllers[family];
		if (!value) throw new Error("Missing audio controller.");
		return value;
	};
	it.each([
		"Exit",
		"Refresh",
	])("retires a picker during/after %s without interrupting settlement", async (command) => {
		fixture = await createFixtureFn({
			family,
		});
		const f = fixture;
		const input = inputFn();
		const oldOpenFn = readFn().openFilesImportFn;
		const oldChangeFn = readFn().onFilesChangeFn;
		await act(async () => oldOpenFn());
		const click = vi.spyOn(input, "click");
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				oldOpenFn();
				oldChangeFn(selectionFn(input));
			});
			await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
			expect(click).not.toHaveBeenCalled();
			expect(f.importResourcesFn).not.toHaveBeenCalled();
			expect(input.disabled).toBe(true);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		expect(command === "Exit" ? f.leaveFn : f.refreshProjectFn).toHaveBeenCalledOnce();
		await act(async () => {
			oldOpenFn();
			oldChangeFn(selectionFn(input));
			readFn().onFilesChangeFn(selectionFn(inputFn()));
		});
		expect(f.importResourcesFn).not.toHaveBeenCalled();
		await act(async () => {
			readFn().openFilesImportFn();
			readFn().onFilesChangeFn(selectionFn(inputFn()));
		});
		await vi.waitFor(() =>
			expect(f.importResourcesFn).toHaveBeenCalledExactlyOnceWith({
				projectId: "visual-a",
				type: family,
				files: [
					{
						name: "selected.ogg",
						path: "/selected/selected.ogg",
					},
				],
			}),
		);
	});
	it("rejects the retiring picker before replacement commits and a rebound change without a new open", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((id: string) => (id === "visual-b" ? gate.promise : undefined));
		fixture = await createFixtureFn({
			family,
			projectLoaderFn: loaderFn,
		});
		const f = fixture;
		const old = readFn();
		const input = inputFn();
		await act(async () => old.openFilesImportFn());
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: path.replace("visual-a", "visual-b"),
				});
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("visual-b"));
			await act(async () => old.onFilesChangeFn(selectionFn(input)));
			expect(f.importResourcesFn).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		await act(async () => {
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
			readFn().onFilesChangeFn(selectionFn(inputFn()));
		});
		expect(f.importResourcesFn).not.toHaveBeenCalled();
		await act(async () => {
			readFn().openFilesImportFn();
			readFn().onFilesChangeFn(selectionFn(inputFn()));
		});
		await vi.waitFor(() =>
			expect(f.importResourcesFn).toHaveBeenCalledExactlyOnceWith({
				projectId: "visual-b",
				type: family,
				files: [
					{
						name: "selected.ogg",
						path: "/selected/selected.ogg",
					},
				],
			}),
		);
	});
	it("rejects old picker callbacks during departure and after unmount", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			family,
			outsideLoaderFn: loaderFn,
		});
		const f = fixture;
		const old = readFn();
		const input = inputFn();
		await act(async () => old.openFilesImportFn());
		const click = vi.spyOn(input, "click");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: "/outside",
				});
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			await act(async () => {
				old.openFilesImportFn();
				old.onFilesChangeFn(selectionFn(input));
			});
			expect(click).not.toHaveBeenCalled();
			expect(f.importResourcesFn).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		await act(async () => {
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
		});
		expect(f.importResourcesFn).not.toHaveBeenCalled();
	});
	it("keeps preview and search through picker cancellation and consumes a selected file once", async () => {
		fixture = await createFixtureFn({
			family,
		});
		const f = fixture;
		await act(async () => readFn().togglePlaybackFn(`sample-${family}`));
		expect(readFn().playing).toBe(true);
		const audio = AudioStub.instances[0];
		await act(async () => {
			readFn().openFilesImportFn();
			readFn().onFilesChangeFn(selectionFn(inputFn(), []));
		});
		expect(f.importResourcesFn).not.toHaveBeenCalled();
		expect(readFn().playing).toBe(true);
		await act(async () => {
			readFn().setQueryFn("sample");
			readFn().openFilesImportFn();
		});
		const changeFn = readFn().onFilesChangeFn;
		await act(async () => {
			changeFn(selectionFn(inputFn()));
			changeFn(selectionFn(inputFn()));
		});
		await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(readFn().importPending).toBe(false));
		expect(readFn().query).toBe("sample");
		expect(readFn().playing).toBe(true);
		expect(AudioStub.instances[0]).toBe(audio);
	});
});

it("rejects a stale SFX picker in the tick optimization starts and after it settles", async () => {
	const gate = Promise.withResolvers<void>();
	fixture = await createFixtureFn({
		family: "sfx",
		optimizeGateFn: () => gate.promise,
	});
	const f = fixture;
	const old = controllers.sfx;
	if (!old) throw new Error("Missing SFX.");
	const input = inputFn();
	await act(async () => old.openFilesImportFn());
	const click = vi.spyOn(input, "click");
	try {
		await act(async () => {
			controllers.assignment?.onOptimizeFn();
			old.openFilesImportFn();
			old.onFilesChangeFn(selectionFn(input));
		});
		await vi.waitFor(() => expect(f.optimizeResourcesFn).toHaveBeenCalledOnce());
		expect(f.importResourcesFn).not.toHaveBeenCalled();
		expect(click).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(controllers.assignment?.optimizePending).toBe(false));
	await act(async () => old.onFilesChangeFn(selectionFn(input)));
	expect(f.importResourcesFn).not.toHaveBeenCalled();
});

it("keeps SFX assignment and optimization excluded while an accepted import is pending", async () => {
	const gate = Promise.withResolvers<void>();
	fixture = await createFixtureFn({
		family: "sfx",
		importGateFn: () => gate.promise,
	});
	const f = fixture;
	try {
		await act(async () => {
			controllers.sfx?.openFilesImportFn();
			controllers.sfx?.onFilesChangeFn(selectionFn(inputFn()));
		});
		await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
		await act(async () => {
			controllers.assignment?.assignResourceFn("job:started", "sample-sfx");
			controllers.assignment?.onOptimizeFn();
		});
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		expect(f.optimizeResourcesFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => gate.resolve());
	}
});

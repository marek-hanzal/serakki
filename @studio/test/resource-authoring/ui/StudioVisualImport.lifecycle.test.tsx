// long-file: 287 lines; visual file-picker lifecycle scenarios run for both artwork and image families on one shared catalog fixture and controller capture.
// @vitest-environment jsdom

import { act, type ChangeEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { useStudioArtworkManagerController } from "~studio/artwork-authoring/ui/useStudioArtworkManagerController";
import type { useStudioImageManagerController } from "~studio/image-authoring/ui/useStudioImageManagerController";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { createFixtureFn } from "./StudioVisualCatalog.shortcuts.test/fixture";

const controllers = vi.hoisted(
	(): {
		artwork?: useStudioArtworkManagerController.Output;
		images?: useStudioImageManagerController.Output;
	} => ({}),
);
vi.mock("~studio/artwork-authoring/ui/useStudioArtworkManagerController", async (original) => {
	const actual =
		await original<
			typeof import("~studio/artwork-authoring/ui/useStudioArtworkManagerController")
		>();
	return {
		useStudioArtworkManagerController: (props: useStudioArtworkManagerController.Props) => {
			controllers.artwork = actual.useStudioArtworkManagerController(props);
			return controllers.artwork;
		},
	};
});
vi.mock("~studio/image-authoring/ui/useStudioImageManagerController", async (original) => {
	const actual =
		await original<
			typeof import("~studio/image-authoring/ui/useStudioImageManagerController")
		>();
	return {
		useStudioImageManagerController: (props: useStudioImageManagerController.Props) => {
			controllers.images = actual.useStudioImageManagerController(props);
			return controllers.images;
		},
	};
});
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	delete controllers.artwork;
	delete controllers.images;
	vi.restoreAllMocks();
});
const selectionFn = (input: HTMLInputElement) => {
	Object.defineProperty(input, "files", {
		configurable: true,
		value: [
			new File(
				[
					"test",
				],
				"selected.png",
				{
					type: "image/png",
				},
			),
		],
	});
	const event = new Event("change");
	return {
		bubbles: event.bubbles,
		cancelable: event.cancelable,
		currentTarget: input,
		defaultPrevented: event.defaultPrevented,
		eventPhase: event.eventPhase,
		isTrusted: event.isTrusted,
		nativeEvent: event,
		preventDefault: () => event.preventDefault(),
		isDefaultPrevented: () => event.defaultPrevented,
		stopPropagation: () => event.stopPropagation(),
		isPropagationStopped: () => false,
		persist: () => undefined,
		target: input,
		timeStamp: event.timeStamp,
		type: event.type,
	} satisfies ChangeEvent<HTMLInputElement>;
};

describe.each([
	"artwork",
	"images",
] as const)("%s file picker lifecycle", (family) => {
	const path = `/studio/visual-a/${family}?query=resource&filter=all`;
	const controllerFn = () => {
		const value = controllers[family];
		if (value === undefined) throw new Error("Missing visual controller.");
		return value;
	};
	const openFn = () => {
		const value = controllerFn();
		return "openFilesImportFn" in value ? value.openFilesImportFn : value.openImportFn;
	};
	const inputFn = () => {
		const input = fixture?.host.querySelector<HTMLInputElement>('input[type="file"]');
		if (!input) throw new Error("Missing file input.");
		return input;
	};

	it.each([
		family === "artwork" ? "Exit" : "Refresh",
	])(
		"rejects old picker results and openings during/after %s, preserving accepted settlement",
		async (command) => {
			fixture = await createFixtureFn({
				family,
			});
			const f = fixture;
			const input = inputFn();
			const click = vi.spyOn(input, "click");
			const oldOpenFn = openFn();
			const oldChangeFn = controllerFn().onFilesChangeFn;
			await act(async () => oldOpenFn());
			click.mockClear();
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
				expect(
					f.host.querySelector<HTMLButtonElement>('[data-action^="import "]')?.disabled,
				).toBe(true);
			} finally {
				await act(async () => gate.resolve());
			}
			await vi.waitFor(() =>
				expect(command === "Exit" ? f.leaveFn : f.refreshProjectFn).toHaveBeenCalledOnce(),
			);
			await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
			await act(async () => {
				oldOpenFn();
				oldChangeFn(selectionFn(input));
				controllerFn().onFilesChangeFn(selectionFn(inputFn()));
			});
			expect(f.importResourcesFn).not.toHaveBeenCalled();
			await act(async () => {
				openFn()();
				controllerFn().onFilesChangeFn(selectionFn(inputFn()));
			});
			await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
		},
	);

	it("rejects both retained and newly rebound change callbacks across a pending project replacement", async () => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn((id: string) => (id === "visual-b" ? gate.promise : undefined));
		fixture = await createFixtureFn({
			family,
			projectLoaderFn: loaderFn,
		});
		const f = fixture;
		const input = inputFn();
		const oldOpenFn = openFn();
		const oldChangeFn = controllerFn().onFilesChangeFn;
		await act(async () => oldOpenFn());
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: path.replace("visual-a", "visual-b"),
				});
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("visual-b"));
			await act(async () => oldChangeFn(selectionFn(input)));
			expect(f.importResourcesFn).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		await act(async () => {
			oldOpenFn();
			oldChangeFn(selectionFn(input));
			controllerFn().onFilesChangeFn(selectionFn(inputFn()));
		});
		expect(f.importResourcesFn).not.toHaveBeenCalled();
		await act(async () => {
			openFn()();
			controllerFn().onFilesChangeFn(selectionFn(inputFn()));
		});
		await vi.waitFor(() =>
			expect(f.importResourcesFn).toHaveBeenCalledExactlyOnceWith({
				projectId: "visual-b",
				type: family === "artwork" ? "artwork" : "image",
				files: [
					{
						name: "selected.png",
						path: "/selected/selected.png",
					},
				],
			}),
		);
		await f.navigateFn(path);
		await act(async () => oldChangeFn(selectionFn(input)));
		expect(f.importResourcesFn).toHaveBeenCalledOnce();
	});

	if (family === "artwork") {
		it("keeps a picker valid through catalog search/filter changes and consumes each selection once", async () => {
			fixture = await createFixtureFn({
				family,
			});
			const f = fixture;
			await act(async () => openFn()());
			await f.navigateFn(path.replace("resource", "current").replace("all", "unused"));
			const input = inputFn();
			const changeFn = controllerFn().onFilesChangeFn;
			await act(async () => {
				changeFn(selectionFn(input));
				changeFn(selectionFn(input));
			});
			await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
			await vi.waitFor(() => expect(controllerFn().importPending).toBe(false));
			await act(async () => {
				openFn()();
				controllerFn().onFilesChangeFn(selectionFn(inputFn()));
			});
			await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledTimes(2));
		});
	}

	it.each([
		family === "artwork" ? "success" : "failure",
	])(
		"settles an admitted import after replacement without publishing its %s in the new session",
		async (result) => {
			const gate = Promise.withResolvers<void>();
			fixture = await createFixtureFn({
				family,
				importGateFn: () => gate.promise,
			});
			const f = fixture;
			if (result === "failure")
				f.importResourcesFn.mockImplementationOnce(async () => {
					await gate.promise;
					throw new Error("Old import failed");
				});
			await act(async () => {
				openFn()();
				controllerFn().onFilesChangeFn(selectionFn(inputFn()));
			});
			await vi.waitFor(() => expect(f.importResourcesFn).toHaveBeenCalledOnce());
			try {
				await f.navigateFn(path.replace("visual-a", "visual-b"));
				expect(controllerFn().importPending).toBe(false);
			} finally {
				await act(async () => {
					gate.resolve();
					const releaseFx = await RendererRuntime.runPromise(
						f.admission.acquireReplacementFx("refresh-project", () => false),
					);
					RendererRuntime.runSync(releaseFx);
				});
			}
			if (result === "success")
				await vi.waitFor(() =>
					expect(RendererAtomRegistry.get(StudioProjectAtom("visual-a"))?.revision).toBe(
						2,
					),
				);
			await vi.waitFor(() => expect(controllerFn().importPending).toBe(false));
			expect(controllerFn().importError).toBeUndefined();
			expect(controllerFn().importedCount).toBeUndefined();
			expect(RendererAtomRegistry.get(StudioProjectAtom("visual-b"))?.revision).toBe(1);
		},
	);
});

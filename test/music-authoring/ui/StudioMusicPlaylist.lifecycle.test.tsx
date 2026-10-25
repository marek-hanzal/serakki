// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { useStudioMusicManagerController } from "~/music-authoring/ui/useStudioMusicManagerController";
import type { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createFixtureFn } from "~test/resource-authoring/ui/StudioVisualCatalog.shortcuts.test/fixture";

const observed = vi.hoisted(
	(): {
		current?: useStudioMusicManagerController.Output;
	} => ({}),
);
vi.mock("~/music-authoring/ui/useStudioMusicManagerController", async (original) => {
	const actual =
		await original<typeof import("~/music-authoring/ui/useStudioMusicManagerController")>();
	return {
		useStudioMusicManagerController: () => {
			observed.current = actual.useStudioMusicManagerController();
			return observed.current;
		},
	};
});
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
const readFn = () => {
	if (!observed.current) throw new Error("Missing Music controller.");
	return observed.current;
};
const projectFn = (id = "visual-a") => {
	const project = RendererAtomRegistry.get(StudioProjectAtom(id));
	if (!project) throw new Error("Missing canonical project.");
	return project;
};
const mountFn = async (options: Omit<Parameters<typeof createFixtureFn>[0], "family"> = {}) => {
	fixture = await createFixtureFn({
		...options,
		family: "music",
	});
	fixture.replaceConfigFn.mockImplementation(async (request: saveProjectConfigFx.Props) => {
		const { resources: _resources, ...record } = projectFn(request.projectId);
		return {
			type: "success",
			value: serializeProjectFn({
				...record,
				config: prepareGameConfigFn(request.config),
				previousRevision: request.expectedRevision,
				revision: request.expectedRevision + 1,
			}),
		};
	});
	return fixture;
};
const drainFn = () => {
	if (!fixture) throw new Error("Missing mounted fixture.");
	return RendererRuntime.runPromise(
		fixture.admission.admitWriteFx("replace-config", Effect.void),
	);
};
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	delete observed.current;
});

it.each([
	"Exit",
	"Refresh",
])("rejects old playlist callbacks during/after %s and admits a fresh action", async (command) => {
	const f = await mountFn();
	const oldFn = readFn().togglePlaylistFn;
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
			oldFn("sample-music");
		});
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		expect(f.readProjectFn).not.toHaveBeenCalled();
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		expect(
			f.host.querySelector<HTMLButtonElement>('[data-ui="StudioMusicPlaylist"]')?.disabled,
		).toBe(true);
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	expect(command === "Exit" ? f.leaveFn : f.refreshProjectFn).toHaveBeenCalledOnce();
	await act(async () => oldFn("sample-music"));
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => readFn().togglePlaylistFn("sample-music"));
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(drainFn);
	expect(f.replaceConfigFn.mock.calls[0]?.[0]).toMatchObject({
		projectId: "visual-a",
		expectedRevision: command === "Refresh" ? 2 : 1,
		config: {
			music: {
				playlist: [
					"sample-music",
				],
			},
		},
	});
	expect(readFn().playlistResourceUids.has("sample-music")).toBe(true);
});

it("rejects the old callback before and after project replacement, then writes only the successor", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn((id: string) => (id === "visual-b" ? gate.promise : undefined));
	const f = await mountFn({
		projectLoaderFn: loaderFn,
	});
	const oldFn = readFn().togglePlaylistFn;
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: "/desktop/studio/visual-b/music",
			});
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalledWith("visual-b"));
		await act(async () => oldFn("sample-music"));
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	await act(async () => oldFn("sample-music"));
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => readFn().togglePlaylistFn("sample-music"));
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(drainFn);
	expect(f.replaceConfigFn.mock.calls[0]?.[0]).toMatchObject({
		projectId: "visual-b",
		expectedRevision: 1,
	});
	expect(projectFn("visual-a").revision).toBe(1);
	expect(projectFn("visual-b").config.music?.playlist).toEqual([
		"sample-music",
	]);
});

it("rejects callbacks during route departure and after unmount", async () => {
	const gate = Promise.withResolvers<void>();
	const loaderFn = vi.fn(() => gate.promise);
	const f = await mountFn({
		outsideLoaderFn: loaderFn,
	});
	const oldFn = readFn().togglePlaylistFn;
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: "/outside",
			});
		});
		await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
		await act(async () => oldFn("sample-music"));
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	await act(async () => oldFn("sample-music"));
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
});

it("uses the newest canonical snapshot, rejects removed/non-Music UIDs and consumes same-tick admission once", async () => {
	const f = await mountFn();
	const oldFn = readFn().togglePlaylistFn;
	await act(async () => {
		const before = projectFn();
		RendererAtomRegistry.set(StudioProjectAtom("visual-a"), {
			replacement: {
				...before,
				resources: before.resources.filter(({ uid }) => uid !== "sample-music"),
				config: {
					...before.config,
					music: {
						playlist: [],
						playlists: {
							ambient: {
								title: "Ambient",
								tracks: [],
							},
						},
					},
				},
			},
		});
		oldFn("sample-music");
	});
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => {
		readFn().togglePlaylistFn("sample-music");
		readFn().togglePlaylistFn("sample-sfx");
	});
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () =>
		RendererAtomRegistry.set(StudioProjectAtom("visual-a"), {
			replacement: {
				...projectFn(),
				resources: [
					...projectFn().resources,
					{
						uid: "second-music",
						title: "Second",
						type: "music",
						size: 1,
						version: "1",
					},
				],
			},
		}),
	);
	const currentFn = readFn().togglePlaylistFn;
	await act(async () => {
		currentFn("second-music");
		currentFn("second-music");
	});
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
	await act(drainFn);
	expect(readFn().playlistResourceUids.has("second-music")).toBe(true);
	await act(async () => currentFn("second-music"));
	expect(f.replaceConfigFn).toHaveBeenCalledOnce();
	await act(async () => {
		await vi.waitFor(() => expect(readFn().playlistPending).toBe(false));
	});
	await act(async () => readFn().togglePlaylistFn("second-music"));
	await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledTimes(2));
	await act(drainFn);
	expect(projectFn().config.music?.playlist).toEqual([]);
	expect(projectFn().config.music?.playlists).toEqual({
		ambient: {
			title: "Ambient",
			tracks: [],
		},
	});
});

it.each([
	"success",
	"failure",
] as const)(
	"settles an accepted %s only in its original project and keeps successor presentation independent",
	async (result) => {
		const f = await mountFn();
		const commitFn = f.replaceConfigFn.getMockImplementation();
		if (!commitFn) throw new Error("Missing native commit.");
		const gate = Promise.withResolvers<void>();
		f.replaceConfigFn.mockImplementationOnce(async (request: saveProjectConfigFx.Props) => {
			await gate.promise;
			if (result === "failure")
				return {
					type: "failure",
					error: {
						operation: "replace-config",
						message: "Native playlist failure.",
					},
				};
			return commitFn(request);
		});
		try {
			await act(async () => readFn().togglePlaylistFn("sample-music"));
			await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledOnce());
			await f.navigateFn("/desktop/studio/visual-b/music");
			expect(readFn().playlistPending).toBe(false);
			expect(readFn().playlistError).toBeUndefined();
			await act(async () => readFn().togglePlaylistFn("sample-music"));
		} finally {
			await act(async () => {
				gate.resolve();
				await drainFn();
			});
		}
		await vi.waitFor(() => expect(f.replaceConfigFn).toHaveBeenCalledTimes(2));
		await act(drainFn);
		expect(f.replaceConfigFn.mock.calls.map(([request]) => request.projectId)).toEqual([
			"visual-a",
			"visual-b",
		]);
		expect(projectFn("visual-a").revision).toBe(result === "success" ? 2 : 1);
		expect(projectFn("visual-b").config.music?.playlist).toEqual([
			"sample-music",
		]);
		expect(readFn().playlistError).toBeUndefined();
		expect(readFn().playlistPending).toBe(false);
	},
);

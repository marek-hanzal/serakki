import type { z } from "zod";
// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import type { useStudioPlaylistFormController } from "~studio/music-authoring/ui/useStudioPlaylistFormController";
import { createFixtureFn } from "~test/resource-authoring/ui/StudioVisualCatalog.shortcuts.test/fixture";
import { createStudioProjectIdPlaylistsPlaylistUidDetailViewFn } from "~studio/studio-entry/ui/createStudioProjectIdPlaylistsPlaylistUidDetailViewFn";
const Uids = {
	second: 8003,
	start: 6031,
	sampleMusic: 6032,
	first: 6033,
};

const observed = vi.hoisted(
	(): {
		current?: useStudioPlaylistFormController.Output;
	} => ({}),
);
vi.mock("~studio/music-authoring/ui/useStudioPlaylistFormController", async (original) => {
	const actual =
		await original<
			typeof import("~studio/music-authoring/ui/useStudioPlaylistFormController")
		>();
	return {
		useStudioPlaylistFormController: (props: useStudioPlaylistFormController.Props) => {
			observed.current = actual.useStudioPlaylistFormController(props);
			return observed.current;
		},
	};
});
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
const readFn = () => {
	if (observed.current === undefined) throw new Error("Missing playlist draft.");
	return observed.current;
};
const projectFn = () => {
	const project = RendererAtomRegistry.get(StudioProjectAtom("visual-a"));
	if (project === undefined) throw new Error("Missing project.");
	return project;
};
const publishMusicFn = (music: z.infer<typeof MusicSchema>, revision: number) => {
	const project = projectFn();
	RendererAtomRegistry.set(StudioProjectAtom(project.projectId), {
		replacement: {
			...project,
			revision,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(project.config),
				music,
			}),
		},
	});
};
const mountFn = async (playlistListLoaderFn?: () => Promise<void>) => {
	fixture = await createFixtureFn({
		family: "music",
		playlistListLoaderFn,
		initialPath: `/desktop/studio/visual-a/playlists/${Uids.first}/detail`,
		playlistViewFn: createStudioProjectIdPlaylistsPlaylistUidDetailViewFn(
			"/desktop/studio/$projectId/playlists/$playlistUid",
		).component,
	});
	await act(async () =>
		publishMusicFn(
			{
				defaultPlaylistUid: Uids.start,

				playlists: {
					[Uids.start]: {
						title: "Start",
						tracks: [
							Uids.sampleMusic,
						],
					},

					[Uids.first]: {
						title: "First",
						tracks: [],
					},
					[Uids.second]: {
						title: "Second",
						tracks: [
							Uids.sampleMusic,
						],
					},
				},
			},
			1,
		),
	);
	return fixture;
};
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	delete observed.current;
	vi.restoreAllMocks();
});

it("keeps a named draft local and saves only its exact entry over a confirmed peer publication", async () => {
	vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
	const returnGate = Promise.withResolvers<void>();
	const playlistListLoaderFn = vi.fn(() => returnGate.promise);
	const f = await mountFn(playlistListLoaderFn);
	await act(async () => {
		f.host.querySelector<HTMLButtonElement>('[data-action="open section detail"]')?.click();
	});
	expect(f.host.querySelector('[data-ui="StudioPlaylistDetail"]')).not.toBeNull();
	await act(async () =>
		publishMusicFn(
			{
				defaultPlaylistUid: Uids.start,

				playlists: {
					[Uids.start]: {
						title: "Start",
						tracks: [
							Uids.sampleMusic,
						],
					},

					[Uids.first]: {
						title: "Published first",
						tracks: [],
					},
					[Uids.second]: {
						title: "Second",
						tracks: [
							Uids.sampleMusic,
						],
					},
				},
			},
			2,
		),
	);
	expect(readFn().dirty).toBe(false);
	expect(readFn().value.title).toBe("Published first");
	await act(async () =>
		readFn().setValueFn((current) => ({
			...current,
			isDefault: true,
		})),
	);
	expect(readFn().dirty).toBe(true);
	expect(projectFn().config.music?.defaultPlaylistUid).toBe(Uids.start);
	await act(async () => readFn().discardFn());
	expect(readFn().value.isDefault).toBe(false);
	expect(readFn().dirty).toBe(false);
	await act(async () =>
		readFn().setValueFn({
			isDefault: false,
			title: "Discard me",
			tracks: [],
		}),
	);
	await act(async () => {
		f.host
			.querySelector<HTMLButtonElement>('[data-action="discard playlist changes"]')
			?.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "d",
					bubbles: true,
					cancelable: true,
				}),
			);
	});
	expect(readFn().dirty).toBe(true);
	expect(readFn().value.title).toBe("Discard me");
	expect(f.host.querySelector('[data-ui="StudioPlaylistDeleteState"]')).not.toBeNull();
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
	expect(readFn().dirty).toBe(false);
	expect(readFn().value.title).toBe("Published first");
	await act(async () => {
		f.host.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "i",
				code: "KeyI",
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	const title = f.host.querySelector<HTMLInputElement>('[name="playlist-title"]');
	if (title === null) throw new Error("Missing playlist title field.");
	expect(title.value).toBe("Published first");
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
			title,
			"Edited",
		);
		title.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
	await act(async () => {
		f.host.querySelector<HTMLButtonElement>('[data-action="open section all"]')?.click();
	});
	await act(async () => {
		f.host
			.querySelector<HTMLButtonElement>(
				`[data-action="toggle playlist track ${Uids.sampleMusic}"]`,
			)
			?.click();
	});
	await act(async () => {
		f.host.querySelector<HTMLButtonElement>('[data-action="open section detail"]')?.click();
	});
	expect(f.host.querySelector<HTMLInputElement>('[name="playlist-title"]')?.value).toBe("Edited");
	expect(readFn().value.tracks).toEqual([
		Uids.sampleMusic,
	]);
	await act(async () =>
		readFn().setValueFn((current) => ({
			...current,
			isDefault: true,
		})),
	);
	expect(projectFn().config.music?.playlists?.[Uids.first]?.title).toBe("Published first");
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () =>
		publishMusicFn(
			{
				playlists: {
					[Uids.first]: {
						title: "Published first",
						tracks: [],
					},
					[Uids.second]: {
						title: "Peer edit",
						tracks: [],
					},
				},
			},
			3,
		),
	);
	expect(readFn().value).toEqual({
		isDefault: true,
		title: "Edited",
		tracks: [
			Uids.sampleMusic,
		],
	});
	const saveTarget = f.host.querySelector<HTMLInputElement>('[name="playlist-title"]');
	if (saveTarget === null) throw new Error("Missing playlist title field.");
	const saveKey = new KeyboardEvent("keydown", {
		key: "s",
		code: "KeyS",
		metaKey: true,
		bubbles: true,
		cancelable: true,
	});
	await act(async () => {
		saveTarget.focus();
		saveTarget.dispatchEvent(saveKey);
	});
	expect(saveKey.defaultPrevented).toBe(true);
	await vi.waitFor(() => expect(readFn().confirmation).toBeDefined());
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	await act(async () => {
		readFn().confirmation?.saveFn();
	});
	await vi.waitFor(() => expect(readFn().pending).toBe(false));
	expect(f.replaceConfigFn).toHaveBeenCalledOnce();
	expect(projectFn().config.music).toEqual({
		defaultPlaylistUid: Uids.first,
		playlists: {
			[Uids.first]: {
				title: "Edited",
				tracks: [
					Uids.sampleMusic,
				],
			},
			[Uids.second]: {
				title: "Peer edit",
				tracks: [],
			},
		},
	});
	await act(async () =>
		readFn().setValueFn((current) => ({
			...current,
			isDefault: false,
		})),
	);
	await act(async () => {
		await readFn().saveFn();
	});
	expect(projectFn().config.music).not.toHaveProperty("defaultPlaylistUid");
	expect(f.replaceConfigFn).toHaveBeenCalledTimes(2);
	const oldSaveFn = readFn().saveFn;
	await f.navigateFn(`/desktop/studio/visual-a/playlists/${Uids.second}/detail`);
	await act(async () => {
		await oldSaveFn();
	});
	expect(f.replaceConfigFn).toHaveBeenCalledTimes(2);
	expect(readFn().value.title).toBe("Peer edit");
	await act(async () =>
		readFn().setValueFn((current) => ({
			...current,
			isDefault: true,
		})),
	);
	expect(readFn().dirty).toBe(true);
	expect(projectFn().config.music).not.toHaveProperty("defaultPlaylistUid");
	await act(async () => {
		f.host.querySelector<HTMLButtonElement>('[data-action="open section delete"]')?.click();
	});
	try {
		await act(async () => {
			f.host.querySelector<HTMLButtonElement>('[data-action="delete playlist"]')?.click();
		});
		expect(f.replaceConfigFn).toHaveBeenCalledTimes(2);
		await act(async () => {
			document
				.querySelector<HTMLButtonElement>('[data-action="confirm playlist deletion"]')
				?.click();
		});
		await vi.waitFor(() => expect(playlistListLoaderFn).toHaveBeenCalledOnce());
		expect(f.replaceConfigFn).toHaveBeenCalledTimes(3);
		expect(projectFn().config.music?.playlists).not.toHaveProperty(String(Uids.second));
		expect(projectFn().config.music).not.toHaveProperty("defaultPlaylistUid");
		expect(f.host.querySelector('[data-ui="StudioPlaylistForm"]')).not.toBeNull();
		expect(readFn().pending).toBe(true);
		expect(readFn().missing).toBe(false);
		expect(f.host.querySelector('[data-ui="StudioDraftUnavailable"]')).toBeNull();
	} finally {
		await act(async () => returnGate.resolve());
	}
	await vi.waitFor(() =>
		expect(f.host.querySelector('[data-ui="StudioPlaylistForm"]')).toBeNull(),
	);
	expect(projectFn().config.music).toEqual({
		playlists: {
			[Uids.first]: {
				title: "Edited",
				tracks: [
					Uids.sampleMusic,
				],
			},
		},
	});
	expect(f.router.state.location.pathname).toBe("/desktop/studio/visual-a/playlists");
});

it("retains an edited deleted playlist without resurrecting its identity", async () => {
	const f = await mountFn();
	await act(async () =>
		readFn().setValueFn({
			isDefault: false,
			title: "Unsaved",
			tracks: [
				Uids.sampleMusic,
			],
		}),
	);
	const oldSaveFn = readFn().saveFn;
	await act(async () =>
		publishMusicFn(
			{
				defaultPlaylistUid: Uids.start,

				playlists: {
					[Uids.start]: {
						title: "Start",
						tracks: [
							Uids.sampleMusic,
						],
					},

					[Uids.second]: {
						title: "Second",
						tracks: [],
					},
				},
			},
			2,
		),
	);
	expect(readFn().missing).toBe(true);
	expect(readFn().value).toEqual({
		isDefault: false,
		title: "Unsaved",
		tracks: [
			Uids.sampleMusic,
		],
	});
	await act(async () => {
		await readFn().saveFn();
		await oldSaveFn();
	});
	expect(f.replaceConfigFn).not.toHaveBeenCalled();
	expect(projectFn().config.music?.playlists).not.toHaveProperty(String(Uids.first));
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				cancelable: true,
			}),
		);
	});
	await vi.waitFor(() =>
		expect(f.router.state.location.pathname).toBe("/desktop/studio/visual-a/playlists"),
	);
	expect(f.host.querySelector('[data-ui="StudioPlaylistForm"]')).toBeNull();
});

const U = {
	edited: 6101,
	other: 6102,
	track: 6201,
} as const;
import { expect, it } from "vitest";
import { replacePlaylistConfigFn } from "~studio/music-authoring/fn/replacePlaylistConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("claims the default on start only when selected, releases it only while it names this playlist and keeps it on deletion", () => {
	const other = {
		title: "Other",
		tracks: [
			U.track,
		],
	};
	const config = {
		...studioTestConfig,
		music: {
			defaultPlaylistUid: U.other,
			playlists: {
				[U.edited]: {
					title: "Before",
					tracks: [],
				},
				[U.other]: other,
			},
		},
	};
	const draft = {
		uid: U.edited,
		title: "After",
		tracks: [
			U.track,
		],
		isDefault: false,
	};
	const kept = replacePlaylistConfigFn({
		config,
		playlistUid: U.edited,
		replacement: draft,
	});
	expect(kept.music).toEqual({
		defaultPlaylistUid: U.other,
		playlists: {
			[U.edited]: {
				title: "After",
				tracks: [
					U.track,
				],
			},
			[U.other]: other,
		},
	});
	const claimed = replacePlaylistConfigFn({
		config: kept,
		playlistUid: U.edited,
		replacement: {
			...draft,
			isDefault: true,
		},
	});
	expect(claimed.music?.defaultPlaylistUid).toBe(U.edited);
	expect(
		replacePlaylistConfigFn({
			config: claimed,
			playlistUid: U.edited,
			replacement: draft,
		}).music,
	).toEqual({
		playlists: kept.music?.playlists,
	});
	expect(
		replacePlaylistConfigFn({
			config: claimed,
			playlistUid: U.other,
			replacement: undefined,
		}).music,
	).toEqual({
		defaultPlaylistUid: U.edited,
		playlists: {
			[U.edited]: kept.music?.playlists[U.edited],
		},
	});
	expect(
		replacePlaylistConfigFn({
			config: claimed,
			playlistUid: U.edited,
			replacement: undefined,
		}).music,
	).toEqual({
		defaultPlaylistUid: U.edited,
		playlists: {
			[U.other]: other,
		},
	});
});

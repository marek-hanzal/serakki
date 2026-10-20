// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { EditorMusicSelection } from "~/music-authoring/ui/EditorMusicSelection";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const playback = vi.hoisted(() => ({
	togglePlaybackFn: vi.fn(),
	seekPlaybackFn: vi.fn(),
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => {
	const useEditorProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(editorTestConfig),
					projectId: "project",
					resources: [
						{
							uid: "track-a",
							title: "Forest",
							type: "music",
							size: 1,
							version: "1",
						},
						{
							uid: "track-b",
							title: "Tavern",
							type: "music",
							size: 1,
							version: "1",
						},
					],
				}) as const,
			[],
		);
	return {
		useEditorProject,
	};
});
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => {
	const useEditorProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(editorTestConfig),
					projectId: "project",
					resources: [
						{
							uid: "track-a",
							title: "Forest",
							type: "music",
							size: 1,
							version: "1",
						},
						{
							uid: "track-b",
							title: "Tavern",
							type: "music",
							size: 1,
							version: "1",
						},
					],
				}) as const,
			[],
		);
	return {
		useEditorProjectSearch: () => useTestEditorProjectSearch(useEditorProject()),
	};
});
vi.mock("~/audio-authoring/ui/useEditorAudioPreview", () => ({
	useEditorAudioPreview: () => ({
		...playback,
		playing: false,
		playbackProgress: 0,
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("previews a candidate without assigning it, then assigns its exact resource ID", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const changeFn = vi.fn();
	try {
		await act(async () =>
			root.render(
				<TranslationTestProvider>
					<EditorMusicSelection onChangeFn={changeFn} />
				</TranslationTestProvider>,
			),
		);
		const input = host.querySelector("input");
		if (!(input instanceof HTMLInputElement)) throw new Error("Expected music input.");
		await act(async () => input.click());
		const options = document.querySelectorAll('[data-ui="EditorSearchComboboxOption"]');
		expect(options).toHaveLength(2);
		const playbackButton = options[1]?.querySelector('[data-ui="EditorMusicOptionPlayback"]');
		if (!(playbackButton instanceof HTMLElement)) throw new Error("Expected playback button.");
		await act(async () => playbackButton.click());
		expect(playback.togglePlaybackFn).toHaveBeenCalledWith("track-b");
		expect(changeFn).not.toHaveBeenCalled();
		const selectedOption = options[1];
		if (!(selectedOption instanceof HTMLButtonElement))
			throw new Error("Expected music option.");
		await act(async () => selectedOption.click());
		expect(changeFn).toHaveBeenCalledWith("track-b");
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

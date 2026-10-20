// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useEditorMusicSelectionController } from "~/music-authoring/ui/useEditorMusicSelectionController";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";

const audio = vi.hoisted(() => {
	const resourceUids: readonly string[] = [];
	return {
		resourceUids,
		togglePlaybackFn: vi.fn(),
		seekPlaybackFn: vi.fn(),
	};
});
let project: ProjectPayloadSchema.Type;
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(project),
}));
vi.mock("~/audio-authoring/ui/useEditorAudioPreview", () => ({
	useEditorAudioPreview: ({ resourceUids }: { readonly resourceUids: readonly string[] }) => {
		audio.resourceUids = resourceUids;
		return {
			activeResourceUid: "shared",
			playing: true,
			playbackProgress: 0.5,
			volume: 100,
			setVolumeFn: vi.fn(),
			togglePlaybackFn: audio.togglePlaybackFn,
			seekPlaybackFn: audio.seekPlaybackFn,
		};
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("uses only current Music identities for search and selected playback after a project/type change", async () => {
	const track = {
		uid: "shared",
		title: "Forest",
		type: "music",
		size: 1,
		version: "1",
	} as const;
	project = {
		...boardSpaceProject,
		projectId: "music-a",
		resources: [
			track,
		],
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const changeFn = vi.fn();
	let output: useEditorMusicSelectionController.Output | undefined;
	const Probe = ({ resourceUid }: { readonly resourceUid: string }) => {
		output = useEditorMusicSelectionController({
			resourceUid,
			onChangeFn: changeFn,
		});
		return null;
	};
	const readOutputFn = () => {
		if (output === undefined) throw new Error("Missing Music selection controller.");
		return output;
	};
	try {
		await act(async () => root.render(<Probe resourceUid="shared" />));
		expect(readOutputFn().selected?.uid).toBe("shared");
		expect(readOutputFn().selectedActive).toBe(true);
		readOutputFn().seekSelectedFn(0.25);
		readOutputFn().toggleSelectedFn();
		expect(audio.seekPlaybackFn).toHaveBeenCalledWith("shared", 0.25);
		expect(audio.togglePlaybackFn).toHaveBeenCalledWith("shared");
		audio.seekPlaybackFn.mockClear();
		audio.togglePlaybackFn.mockClear();

		project = {
			...project,
			projectId: "music-b",
			resources: [
				{
					...track,
					type: "sfx",
				},
				{
					...track,
					uid: "current",
					title: "Tavern",
				},
			],
		};
		await act(async () => root.render(<Probe resourceUid="shared" />));
		expect(audio.resourceUids).toEqual([
			"current",
		]);
		expect(readOutputFn().options.map(({ id }) => id)).toEqual([
			"current",
		]);
		expect(readOutputFn().searchFn("Forest")).toEqual([]);
		expect(readOutputFn().selected).toBeUndefined();
		readOutputFn().seekSelectedFn(0.5);
		readOutputFn().toggleSelectedFn();
		expect(audio.seekPlaybackFn).not.toHaveBeenCalled();
		expect(audio.togglePlaybackFn).not.toHaveBeenCalled();

		await act(async () => root.render(<Probe resourceUid="current" />));
		expect(readOutputFn().projectId).toBe("music-b");
		expect(readOutputFn().selected?.title).toBe("Tavern");
		expect(readOutputFn().selectedActive).toBe(false);
		readOutputFn().toggleSelectedFn();
		expect(audio.togglePlaybackFn).toHaveBeenCalledWith("current");
		readOutputFn().chooseMusicFn("current");
		readOutputFn().clearMusicFn();
		expect(changeFn.mock.calls).toEqual([
			[
				"current",
			],
			[
				undefined,
			],
		]);
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

// @vitest-environment jsdom

import { createFixtureFn } from "./EditorVisualCatalog.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorVisualEditController } from "~/resource-authoring/ui/useEditorVisualEditController";
import { useEditorResourceMetadataEditController } from "~/resource-authoring/ui/useEditorResourceMetadataEditController";

let current: useEditorResourceMetadataEditController.Output | useEditorVisualEditController.Output;
const Visual = ({ type }: { readonly type: "artwork" | "image" }) => {
	const { resourceUid } = useParams({
		strict: false,
	});
	if (!resourceUid) throw Error("Missing resource.");
	current = useEditorVisualEditController({
		type,
		resourceUid,
		filter: "all",
		query: "",
	});
	return null;
};
const Audio = ({ type }: { readonly type: "music" | "sfx" }) => {
	const { resourceUid } = useParams({
		strict: false,
	});
	const p = useEditorProject();
	const resource = p.resources.find(({ uid }) => uid === resourceUid);
	if (!resource) throw Error("Missing resource.");
	current = useEditorResourceMetadataEditController({
		type,
		resource,
	});
	return null;
};
const pathFn = (type: "artwork" | "image" | "music" | "sfx", projectId = "visual-a") =>
	`/desktop/studio/${projectId}/${type === "image" ? "images" : type}/${
		{
			artwork: "item-water",
			image: "hero",
			music: "sample-music",
			sfx: "sample-sfx",
		}[type]
	}/edit`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
const mountFn = async (type: "artwork" | "image" | "music" | "sfx") => {
	const View = () =>
		type === "artwork" || type === "image" ? <Visual type={type} /> : <Audio type={type} />;
	fixture = await createFixtureFn({
		family: type === "image" ? "images" : type,
		initialPath: pathFn(type),
		editViewFn: View,
		deleteViewFn: View,
	});
	return fixture;
};

it.each([
	"artwork",
	"image",
	"music",
	"sfx",
] as const)("rejects stale %s edit callbacks after project replacement", async (type) => {
	const f = await mountFn(type);
	await act(async () => current.setTitleFn("Local A"));
	const old = current;
	const writeFn = vi.fn(async () => {
		throw Error("A retired UI action must not write.");
	});
	const bridge: unknown = Reflect.get(globalThis, "serakki");
	if (typeof bridge !== "object" || bridge === null) throw Error("Missing native bridge.");
	const editor: unknown = Reflect.get(bridge, "editor");
	if (typeof editor !== "object" || editor === null) throw Error("Missing native editor.");
	Object.assign(editor, {
		replaceResourceFn: writeFn,
		saveResourceMetadataFn: writeFn,
	});
	await act(async () => RendererRuntime.runSync(EditorUnsavedChanges).discardAllFn());
	await f.navigateFn(pathFn(type, "visual-b"));
	await act(async () => current.setTitleFn("Local B"));
	const navigate = vi.spyOn(f.router, "navigate");
	const commit = vi.spyOn(f.router, "commitLocation");
	await act(async () => {
		expect(await old.saveFn()).toBe(false);
		old.setTitleFn("Stale A");
		void old.discardFn();
	});
	expect(writeFn).not.toHaveBeenCalled();
	expect(current.title).toBe("Local B");
	expect(current.dirty).toBe(true);
	expect(navigate).not.toHaveBeenCalled();
	expect(commit).not.toHaveBeenCalled();
});

it.each([
	"artwork",
	"music",
] as const)("keeps the %s draft intact when old Discard runs during Exit/Refresh", async (type) => {
	const f = await mountFn(type);
	await act(async () => current.setTitleFn("Keep draft"));
	const old = current;
	// Exit must first decide the dirty draft. Holding replacement admission directly isolates
	// the same boundary used by Refresh without letting the leave dialog decide this draft.
	const releaseFx = await RendererRuntime.runPromise(
		f.admission.acquireReplacementFx("refresh-project", () => false),
	);
	try {
		await act(async () => {
			void old.discardFn();
			old.setTitleFn("Stale");
		});
		expect(current.title).toBe("Keep draft");
		expect(current.dirty).toBe(true);
	} finally {
		await RendererRuntime.runPromise(releaseFx);
	}
});

// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorMcpCommandAtom } from "~/authoring-mcp/atom/EditorMcpCommandAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorMcp.shortcuts.test/fixture";

interface SettingsView {
	readonly authtoken: string;
	readonly ngrokDomain: string;
	readonly onSaveNgrokFn: () => void;
	readonly onSetAuthtokenFn: (value: string) => void;
	readonly onSetNgrokDomainFn: (value: string) => void;
}
const view = vi.hoisted(
	(): {
		settings: SettingsView | undefined;
	} => ({
		settings: undefined,
	}),
);
vi.mock("~/authoring-mcp/ui/EditorMcpSettings", () => ({
	EditorMcpSettings: (props: SettingsView) => {
		view.settings = props;
		return null;
	},
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (projectId === undefined) throw Error("Missing project.");
		return useAtomValue(EditorProjectAtom(projectId));
	},
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
const releases: (() => void)[] = [];
afterEach(async () => {
	await act(async () => {
		for (const releaseFn of releases.splice(0)) releaseFn();
	});
	await fixture?.closeFn();
	fixture = undefined;
	view.settings = undefined;
});
const path = "/desktop/studio/mcp-a/mcp/ngrok";
const readSettingsFn = () => {
	if (view.settings === undefined) throw new Error("Missing Ngrok settings.");
	return view.settings;
};
const editDraftFn = async (token = "draft-token", domain = "draft.ngrok-free.app") => {
	await act(async () => {
		readSettingsFn().onSetAuthtokenFn(token);
		readSettingsFn().onSetNgrokDomainFn(domain);
	});
};
const mountFn = async () => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	await vi.waitFor(() => expect(view.settings).toBeDefined());
	await editDraftFn();
	return fixture;
};

it("retains the Ngrok draft when Refresh refuses the captured save before admission", async () => {
	const f = await mountFn();
	const saveFn = readSettingsFn().onSaveNgrokFn;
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
			f.refreshFn();
			saveFn();
		});
		expect(f.configureFn).not.toHaveBeenCalled();
		expect(readSettingsFn()).toMatchObject({
			authtoken: "draft-token",
			ngrokDomain: "draft.ngrok-free.app",
		});
	} finally {
		await act(async () => gate.resolve());
	}
});

it("retains the draft when the command owner refuses configure during another accepted command", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<void>();
	f.commandFn.mockImplementation(async () => {
		await gate.promise;
		return {
			overview: f.overview,
		};
	});
	try {
		await act(async () => {
			RendererAtomRegistry.set(EditorMcpCommandAtom, {
				type: "execute",
				command: "start-local",
			});
		});
		await vi.waitFor(() => expect(f.commandFn).toHaveBeenCalledOnce());
		await act(async () => readSettingsFn().onSaveNgrokFn());
		expect(f.configureFn).not.toHaveBeenCalled();
		expect(readSettingsFn()).toMatchObject({
			authtoken: "draft-token",
			ngrokDomain: "draft.ngrok-free.app",
		});
	} finally {
		await act(async () => gate.resolve());
	}
});

it("retains a failed configure draft and clears it only after the retry succeeds", async () => {
	const f = await mountFn();
	const failed = Promise.withResolvers<typeof f.overview>();
	releases.push(() => failed.resolve(f.overview));
	f.configureFn.mockImplementationOnce(() => failed.promise);
	await act(async () => readSettingsFn().onSaveNgrokFn());
	await vi.waitFor(() => expect(f.configureFn).toHaveBeenCalledOnce());
	expect(readSettingsFn()).toMatchObject({
		authtoken: "draft-token",
		ngrokDomain: "draft.ngrok-free.app",
	});
	await act(async () => failed.reject(new Error("Configuration write failed.")));
	await vi.waitFor(() =>
		expect(RendererAtomRegistry.get(EditorMcpCommandAtom).kind).toBe("error"),
	);
	expect(readSettingsFn()).toMatchObject({
		authtoken: "draft-token",
		ngrokDomain: "draft.ngrok-free.app",
	});
	const saved = {
		...f.overview,
		ngrokDomain: "draft.ngrok-free.app",
	};
	f.configureFn.mockResolvedValueOnce(saved);
	await act(async () => readSettingsFn().onSaveNgrokFn());
	await vi.waitFor(() => expect(readSettingsFn().authtoken).toBe(""));
	expect(f.configureFn).toHaveBeenCalledTimes(2);
	expect(readSettingsFn().ngrokDomain).toBe(saved.ngrokDomain);
});

it("keeps newer edits after old success and retires the consumed draft's captured save", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<typeof f.overview>();
	releases.push(() => gate.resolve(f.overview));
	f.configureFn.mockImplementationOnce(() => gate.promise);
	const saveFn = readSettingsFn().onSaveNgrokFn;
	await act(async () => {
		saveFn();
		saveFn();
	});
	await vi.waitFor(() => expect(f.configureFn).toHaveBeenCalledOnce());
	await editDraftFn("new-token", "new.ngrok-free.app");
	await act(async () => gate.resolve(f.overview));
	expect(readSettingsFn()).toMatchObject({
		authtoken: "new-token",
		ngrokDomain: "new.ngrok-free.app",
	});
	await act(async () => saveFn());
	expect(f.configureFn).toHaveBeenCalledOnce();
	const currentSaveFn = readSettingsFn().onSaveNgrokFn;
	f.configureFn.mockResolvedValueOnce({
		...f.overview,
		ngrokDomain: "new.ngrok-free.app",
	});
	await act(async () => currentSaveFn());
	await vi.waitFor(() => expect(readSettingsFn().authtoken).toBe(""));
	await act(async () => currentSaveFn());
	expect(f.configureFn).toHaveBeenCalledTimes(2);
});

it.each([
	"tab",
	"project",
])(
	"settles configure across a %s replacement without clearing the current draft",
	async (replacement) => {
		const f = await mountFn();
		const gate = Promise.withResolvers<typeof f.overview>();
		releases.push(() => gate.resolve(f.overview));
		f.configureFn.mockImplementationOnce(() => gate.promise);
		await act(async () => readSettingsFn().onSaveNgrokFn());
		await vi.waitFor(() => expect(f.configureFn).toHaveBeenCalledOnce());
		if (replacement === "tab") {
			await f.navigateFn(path.replace("/ngrok", "/server"));
			await f.navigateFn(path);
		} else await f.navigateFn(path.replace("mcp-a", "mcp-b"));
		await act(async () =>
			gate.resolve({
				...f.overview,
				ngrokDomain: "draft.ngrok-free.app",
			}),
		);
		await vi.waitFor(() =>
			expect(RendererAtomRegistry.get(EditorMcpCommandAtom).kind).toBe("ready"),
		);
		expect(f.configureFn).toHaveBeenCalledOnce();
		expect(readSettingsFn()).toMatchObject({
			authtoken: "draft-token",
			ngrokDomain: "draft.ngrok-free.app",
		});
	},
);

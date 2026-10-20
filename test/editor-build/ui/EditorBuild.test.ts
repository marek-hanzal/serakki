// @vitest-environment jsdom
import { resolvePath } from "@tanstack/react-router";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

import { Effect, Layer, ManagedRuntime } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { act, createElement, type AnchorHTMLAttributes, type ButtonHTMLAttributes } from "react";
import { createRoot } from "react-dom/client";
import { match } from "ts-pattern";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createArtifact = (
	contentHash: string,
	revision: number,
	diagnostics: GameDiagnosticsSchema.Type = [],
) => ({
	projectId: "editor-test",
	version: "1.0",
	contentHash,
	diagnostics,
	revision,
	size: 2,
});

const buildSuccessFn = (
	artifact: ReturnType<typeof createArtifact>,
	mountedRevision = artifact.revision,
) =>
	AsyncResult.success({
		artifact,
		mountedRevision,
		mountedReplacementEpoch: 0,
		mountedVersion: formatVersionFn(VersionPartsSchema.parse(state.project.version)),
	});

const state = vi.hoisted(() => {
	const buildResult: unknown = undefined;
	const catalogState: unknown = undefined;
	const project: Record<string, unknown> = {};
	return {
		buildResult,
		catalogState,
		commandSetters: new Map<string, ReturnType<typeof vi.fn>>(),
		dismissedValidations: new Map<string, unknown>(),
		exportResults: new Map<string, unknown>(),
		installResults: new Map<string, unknown>(),
		project,
		replacementEpoch: 0,
	};
});

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

type MockButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
	readonly params: Record<string, string>;
	readonly search?: Record<string, string>;
	readonly to: string;
	readonly from?: string;
};

// Routed help has its own real-Router lifecycle proof; this fixture owns the domain state.
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

vi.mock("effect/reactivity/Atom", async (importOriginal) => {
	const original = await importOriginal<typeof import("effect/reactivity/Atom")>();
	const familyKinds = [
		"build",
		"install",
		"save",
		"dismiss-validation",
		"export",
	] as const;
	let familyIndex = 0;
	const atom = (kind: (typeof familyKinds)[number] | "open-export", key: string) => {
		const value = {
			kind,
			key,
			pipe: () => value,
		};
		return value;
	};
	return {
		...original,
		family: () => {
			const kind = familyKinds[familyIndex++];
			if (kind === undefined) throw new Error("Unexpected Editor Build atom family.");
			return (key: string) => atom(kind, key);
		},
		fn: () => atom("open-export", "completed-export"),
		setIdleTTL: () => undefined,
	};
});

vi.mock("~/editor-build/service/EditorBuildExport", async () => {
	const { Effect } = await import("effect");
	return {
		EditorBuildExport: Effect.succeed({
			saveArtifactFx: () => Effect.die("Unexpected Build export."),
		}),
	};
});

vi.mock("~/project-authoring/service/EditorProjectHost", async () => {
	const { Effect } = await import("effect");
	return {
		EditorProjectHost: Effect.succeed({
			exportJsonDirectoryFx: () => Effect.die("Unexpected source export."),
		}),
	};
});

vi.mock("~/editor-build/service/EditorBuildRepository", async () => {
	const { Effect } = await import("effect");
	return {
		EditorBuildRepository: Effect.succeed({}),
	};
});

vi.mock("~/authoring-session/atom/EditorProjectAtom", () => ({
	EditorProjectAtom: () => ({}),
}));

vi.mock("~/authoring-session/atom/EditorProjectReplacementEpochAtom", () => ({
	EditorProjectReplacementEpochAtom: (key: string) => ({
		kind: "replacement",
		key,
	}),
}));

vi.mock("@effect/atom-react", async () => {
	const { createContext } = await import("react");
	const hooks = {
		useAtomSet: (atom: {
			readonly kind:
				| "build"
				| "catalog"
				| "dismiss-validation"
				| "export"
				| "install"
				| "open-export"
				| "save";
			readonly key: string;
		}) => {
			const key = `${atom.kind}:${atom.key}`;
			const current = state.commandSetters.get(key);
			if (current !== undefined) return current;
			const setter =
				atom.kind === "dismiss-validation"
					? vi.fn((value: unknown) => state.dismissedValidations.set(atom.key, value))
					: vi.fn();
			state.commandSetters.set(key, setter);
			return setter;
		},
		useAtomValue: (atom: {
			readonly kind:
				| "replacement"
				| "build"
				| "catalog"
				| "dismiss-validation"
				| "export"
				| "install"
				| "open-export"
				| "save";
			readonly key: string;
		}) =>
			match(atom.kind)
				.with("replacement", () => state.replacementEpoch)
				.with("build", () => state.buildResult)
				.with("dismiss-validation", () => state.dismissedValidations.get(atom.key))
				.with("catalog", () => state.catalogState)
				.with("install", () => state.installResults.get(atom.key) ?? AsyncResult.initial())
				.with("export", () => state.exportResults.get(atom.key) ?? AsyncResult.initial())
				.otherwise(() => AsyncResult.initial()),
	};
	return {
		...hooks,
		RegistryContext: createContext({
			get: hooks.useAtomValue,
		}),
	};
});

vi.mock("~/game-catalog/atom/CatalogAtom", () => ({
	CatalogAtom: {
		kind: "catalog",
		key: "canonical",
	},
}));

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { EditorBuildRepository } = await import("~/editor-build/service/EditorBuildRepository");
	const { EditorBuildExport } = await import("~/editor-build/service/EditorBuildExport");
	return {
		RendererRuntime: Object.assign(
			ManagedRuntime.make(
				Layer.mergeAll(
					Layer.succeed(EditorBuildRepository, {
						saveBuildVersionFx: () => Effect.die("Unmocked version command"),
						buildProjectFx: () => Effect.die("Unmocked build command"),
					}),
					Layer.succeed(EditorBuildExport, {
						saveArtifactFx: () => Effect.die("Unmocked export command"),
					}),
				),
			),
			{
				runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) =>
					effect,
			},
		),
	};
});

vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => createElement("span"),
}));

vi.mock("~/ui/ui/LinkButton", () => ({
	LinkButton: ({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) =>
		createElement("button", props, children),
}));
vi.mock("~/ui/ui/LinkButtonLink", () => ({
	LinkButtonLink: ({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) =>
		createElement("a", props, children),
}));

function MockButtonLink({ children, params, search, to, from, ...props }: MockButtonLinkProps) {
	const pathname = Object.entries(params).reduce(
		(path, [key, value]) => path.replace(`$${key}`, value),
		resolvePath(from ?? "/", to),
	);
	const href =
		search === undefined ? pathname : `${pathname}?${new URLSearchParams(search).toString()}`;
	return createElement(
		"a",
		{
			...props,
			href,
		},
		children,
	);
}

vi.mock("~/ui/ui/Button", () => ({
	Button: ({ children, cursorIntent: _cursorIntent, ...props }: MockButtonProps) =>
		createElement("button", props, children),
}));

vi.mock("~/ui/ui/PrimaryButton", () => ({
	PrimaryButton: ({ children, cursorIntent: _cursorIntent, ...props }: MockButtonProps) =>
		createElement("button", props, children),
}));

vi.mock("~/ui/ui/DangerButton", () => ({
	DangerButton: ({ children, cursorIntent: _cursorIntent, ...props }: MockButtonProps) =>
		createElement("button", props, children),
}));

vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: MockButtonLink,
}));

vi.mock("~/ui/ui/PrimaryButtonLink", () => ({
	PrimaryButtonLink: MockButtonLink,
}));

import { StudioProjectIdBuildView as EditorBuild } from "~/editor-entry/ui/StudioProjectIdBuildView";
import { useEditorBuildController } from "~/editor-build/ui/useEditorBuildController";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";

import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const testTranslator = createTranslatorFn({
	translations: {
		Build: {
			value: "Build",
		},
		"Build help": {
			value: "Build help",
		},
		Close: {
			value: "Close",
		},
		"Page help": {
			value: "Page help",
		},
	},
});
let controller: ReturnType<typeof useEditorBuildController> | undefined;
beforeEach(() => {
	state.replacementEpoch = 0;
	controller = undefined;
	state.project = {
		projectId: "editor-test",
		title: "Editor test",
		config: prepareGameConfigFn({
			...editorTestConfig,
			...{
				items: {},
			},
		}),
		resources: [],
		revision: 0,
		version: {
			major: 1,
			minor: 0,
		},
	};
	state.buildResult = AsyncResult.initial();
	state.catalogState = {
		type: "ready",
		games: [],
	};
	state.commandSetters.clear();
	state.dismissedValidations.clear();
	state.exportResults.clear();
	state.installResults.clear();
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const renderBuild = async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const render = async () => {
		await act(async () => {
			root.render(
				createElement(
					TranslationContext.Provider,
					{
						value: testTranslator,
					},
					createElement(EditorBuild),
				),
			);
		});
	};
	await render();
	return {
		container,
		render,
	};
};

const renderController = async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const Probe = () => {
		controller = useEditorBuildController();
		return null;
	};
	const render = async () => {
		await act(async () => root.render(createElement(Probe)));
	};
	await render();
	return render;
};

describe("EditorBuild", () => {
	it("invalidates a retained artifact after same-marker project replacement", async () => {
		const artifact = createArtifact("a".repeat(64), 0);
		state.buildResult = buildSuccessFn(artifact);
		const render = await renderController();
		expect(controller?.artifact).toEqual(artifact);
		state.replacementEpoch = 1;
		await render();
		expect(controller?.project.revision).toBe(0);
		expect(controller?.artifact).toBeUndefined();
		expect(controller?.buildStatus).toBe("stale");
		expect(controller?.installAvailable).toBe(false);
	});
	it("does not expose an unknown Build failure cause", async () => {
		state.buildResult = AsyncResult.fail(new Error("private filesystem detail"));
		const { container } = await renderBuild();
		expect(container.querySelector('[data-ui="EditorBuildActionStatus"]')).not.toBeNull();
		expect(container.textContent).not.toContain("private filesystem detail");
	});

	it("sends the exact current artifact to both output actions", async () => {
		const artifact = createArtifact("a".repeat(64), 0);
		state.buildResult = buildSuccessFn(artifact);
		const { container } = await renderBuild();

		await act(async () => {
			container.querySelector<HTMLElement>('[data-ui="EditorBuildSave"]')?.click();
			container.querySelector<HTMLElement>('[data-ui="EditorBuildInstall"]')?.click();
		});

		expect(state.commandSetters.get(`save:${artifact.contentHash}`)).toHaveBeenCalledWith(
			artifact,
		);
		expect(state.commandSetters.get(`install:${artifact.contentHash}`)).toHaveBeenCalledWith({
			artifact,
		});
	});
});

// Presentation uses a synthetic command runtime; actual Shell admission has a routed suite.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

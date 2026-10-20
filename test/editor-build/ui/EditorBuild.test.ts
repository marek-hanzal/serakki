// @vitest-environment jsdom
import { resolvePath } from "@tanstack/react-router";
import {
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";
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

const unusedResourceDiagnostic = {
	code: "resource:unused" as const,
	severity: "warning" as const,
	message: "The asset is not referenced by the project.",
	path: [
		"resources",
		"unused-asset",
	],
	resourceUid: "unused-asset",
};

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
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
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
	it("keeps structured validation diagnostics distinct from operational failures", async () => {
		const diagnostics = [
			{
				code: "input:units-invalid" as const,
				severity: "error" as const,
				message: "The item has no units to pay its own input cost.",
				path: [
					"items",
					"producer:academy",
					"lines",
					0,
					"inputs",
					0,
				],
				ownerItemUid: "producer:academy",
				lineUid: "line:academy:knowledge",
				inputIndex: 0,
				reason: "self-missing-units" as const,
			},
			{
				code: "resource:unused" as const,
				severity: "warning" as const,
				message: "The asset is not referenced by the project.",
				path: [
					"resources",
					"unused-asset",
				],
				resourceUid: "unused-asset",
			},
			{
				code: "config:key-uid-mismatch" as const,
				severity: "error" as const,
				message: "The item key differs from its UID.",
				path: [
					"items",
					"producer:library",
					"uid",
				],
				entity: "item" as const,
				key: "producer:library",
				uid: "library-uid",
			},
		] satisfies GameDiagnosticsSchema.Type;
		state.project = {
			...state.project,
			config: prepareGameConfigFn({
				...editorTestConfig,
				...{
					items: {
						"producer:academy": {
							...createSimpleItem("academy-uid"),
							interval: {
								intervalMs: 1000,
							},
							uid: "academy-uid",
							title: "Academy",
							lines: [
								createLine({
									trigger: "clock-interval",
								}),
							],
						},
						"producer:library": {
							...createSimpleItem("library-uid"),
							uid: "library-uid",
							title: "Library",
						},
					},
				},
			}),
			resources: [
				{
					uid: "unused-asset",
					type: "artwork",
				},
			],
		};
		state.buildResult = AsyncResult.fail(
			new ProjectRepositoryError({
				operation: "build-project",
				message: "Editor project validation failed.",
				diagnostics,
			}),
		);

		const { container } = await renderBuild();

		expect(container.textContent).toContain("Build blocked by validation");
		expect(container.textContent).toContain("2 blocking errors · 1 warning");
		expect(container.textContent).toContain("Invalid input unit contract");
		expect(
			container.querySelector(
				'a[href="/desktop/studio/editor-test/editor/items/academy-uid/form/interval"]',
			),
		).not.toBeNull();
		expect(
			container.querySelector(
				'a[href="/desktop/studio/editor-test/artwork/unused-asset/detail/overview"]',
			),
		).not.toBeNull();
		expect(
			container.querySelector(
				'a[href="/desktop/studio/editor-test/editor/items/library-uid/form/identity"]',
			),
		).not.toBeNull();
	});

	it("does not expose an unknown Build failure cause", async () => {
		state.buildResult = AsyncResult.fail(new Error("private filesystem detail"));
		const { container } = await renderBuild();
		expect(container.querySelector('[data-ui="EditorBuildActionStatus"]')).not.toBeNull();
		expect(container.textContent).not.toContain("private filesystem detail");
	});

	it("hides an artifact as soon as the canonical project revision changes", async () => {
		state.buildResult = buildSuccessFn(createArtifact("a".repeat(64), 0));
		const render = await renderController();
		expect(controller?.buildStatus).toBe("valid");
		expect(controller?.artifact).toBeDefined();

		state.project = {
			...state.project,
			revision: 1,
		};
		await render();
		expect(controller?.buildStatus).toBe("stale");
		expect(controller?.artifact).toBeUndefined();
	});

	it("keeps a completed disk build available when its marker differs from the mounted projection", async () => {
		const artifact = createArtifact("a".repeat(64), 1);
		state.buildResult = buildSuccessFn(artifact, 0);
		const render = await renderController();
		expect(controller?.artifact).toEqual(artifact);
		expect(controller?.buildStatus).toBe("valid");

		state.project = {
			...state.project,
			revision: 2,
		};
		await render();
		expect(controller?.artifact).toBeUndefined();
		expect(controller?.buildStatus).toBe("stale");
	});

	it("presents the artifact version independently of saved output settings", async () => {
		state.project = {
			...state.project,
			revision: 1_788_449_167_035,
			version: {
				major: 9,
				minor: 2,
			},
		};
		state.buildResult = buildSuccessFn({
			...createArtifact("a".repeat(64), 1_788_449_167_035, [
				unusedResourceDiagnostic,
			]),
			version: "4.2",
		});

		const { container } = await renderBuild();
		const validation = container.querySelector('[data-ui="EditorBuildValidation"]');

		expect(validation?.textContent).toContain("Version v4.2 · 1 warning");
		expect(validation?.textContent).not.toContain("1788449167035");
		expect(validation?.querySelector("strong")?.textContent).toBe("v4.2");
	});

	it("dismisses the current validation while retaining its Build output", async () => {
		state.buildResult = buildSuccessFn(
			createArtifact("a".repeat(64), 0, [
				unusedResourceDiagnostic,
			]),
		);
		const { container, render } = await renderBuild();
		const validation = container.querySelector('[data-ui="EditorBuildValidation"]');
		const dismiss = validation?.querySelector<HTMLButtonElement>(
			'[data-ui="EditorBuildValidationDismiss"]',
		);

		expect(dismiss?.textContent).toBe("Dismiss");
		expect(validation?.textContent).toContain("Validation findings");
		expect(
			Array.from(validation?.querySelectorAll("button") ?? []).some(
				(button) => button.textContent?.trim() === "Build",
			),
		).toBe(false);

		await act(async () => dismiss?.click());
		await render();

		expect(container.querySelector('[data-ui="EditorBuildValidation"]')).toBeNull();
		expect(container.textContent).toContain("Build output");
		expect(container.querySelector('[data-ui="EditorBuildSave"]')).not.toBeNull();
	});

	it("does not show an install result from a different artifact hash", async () => {
		const firstHash = "a".repeat(64);
		const secondHash = "b".repeat(64);
		state.buildResult = buildSuccessFn(createArtifact(firstHash, 0));
		state.installResults.set(
			firstHash,
			AsyncResult.success({
				packageId: firstHash,
			}),
		);
		const render = await renderController();
		expect(controller?.installedPackageId).toBe(firstHash);

		state.buildResult = buildSuccessFn(createArtifact(secondHash, 0));
		await render();
		expect(controller?.installedPackageId).toBeUndefined();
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

	it("shows a settled install failure inside an open major-update confirmation", async () => {
		const artifact = createArtifact("a".repeat(64), 0);
		state.buildResult = buildSuccessFn(artifact);
		state.catalogState = {
			type: "ready",
			games: [
				{
					packageId: artifact.projectId,
					contentHash: "b".repeat(64),
					title: "Existing",
					runtime: "mini" as const,
					version: "2.0",
					serakki: "0.5.0",
					projectRevision: 1,
					source: "user",
				},
			],
		};
		state.installResults.set(
			artifact.contentHash,
			AsyncResult.fail(new Error("Install storage is unavailable.")),
		);
		const { container } = await renderBuild();

		await act(async () => {
			container.querySelector<HTMLElement>('[data-ui="EditorBuildInstall"]')?.click();
		});

		expect(
			container.querySelector('[data-ui="EditorBuildMajorUpdateError"]')?.textContent,
		).toContain("Install storage is unavailable.");
	});

	it("keeps install compatibility bound to built bytes while a different major is drafted", async () => {
		const artifact = createArtifact("b".repeat(64), 0);
		state.buildResult = buildSuccessFn(artifact);
		state.catalogState = {
			type: "ready",
			games: [
				{
					packageId: artifact.projectId,
					contentHash: "a".repeat(64),
					version: "1.8",
					title: "Installed",
					runtime: "mini" as const,
					serakki: "0.5.0",
					projectRevision: 1,
					source: "user",
				},
			],
		};
		await renderController();
		await act(async () => controller?.setMajorFn(2));
		expect(controller?.version.major).toBe(2);
		await act(async () => controller?.installArtifactFn());
		expect(controller?.installConfirmation).toBeUndefined();
		expect(state.commandSetters.get(`install:${artifact.contentHash}`)).toHaveBeenCalledWith({
			artifact,
		});
		controller?.buildFn();
		expect(state.commandSetters.get("build:editor-test")).toHaveBeenCalledWith({
			version: {
				major: 2,
				minor: 0,
			},
		});
	});

	it("keeps a major bundled-package update cancellable before command admission", async () => {
		const artifact = createArtifact("b".repeat(64), 0);
		state.buildResult = buildSuccessFn(artifact);
		state.catalogState = {
			type: "ready",
			games: [
				{
					packageId: "editor-test",
					contentHash: "a".repeat(64),
					title: "Existing",
					runtime: "mini" as const,
					version: "2.0",
					serakki: "1.0.0",
					projectRevision: 1,
					source: "bundled",
				},
			],
		};
		await renderController();
		const install = state.commandSetters.get(`install:${artifact.contentHash}`);

		await act(async () => controller?.installArtifactFn());
		expect(controller?.installAction).toBe("update");
		expect(controller?.installConfirmation).toBeDefined();
		expect(install).not.toHaveBeenCalled();

		await act(async () => controller?.cancelInstallFn());
		expect(controller?.installConfirmation).toBeUndefined();
		expect(install).not.toHaveBeenCalled();

		await act(async () => controller?.installArtifactFn());
		const confirmation = controller?.installConfirmation;
		await act(async () => controller?.confirmInstallFn());
		expect(install).toHaveBeenCalledWith({
			artifact,
			confirmation,
		});
	});

	it("admits a same-major user-package update without confirmation", async () => {
		const artifact = createArtifact("b".repeat(64), 0);
		state.buildResult = buildSuccessFn(artifact);
		state.catalogState = {
			type: "ready",
			games: [
				{
					packageId: "editor-test",
					contentHash: "a".repeat(64),
					title: "Existing",
					runtime: "mini" as const,
					version: "1.9",
					serakki: "1.0.0",
					projectRevision: 1,
					source: "user",
				},
			],
		};
		await renderController();

		await act(async () => controller?.installArtifactFn());

		expect(controller?.installConfirmation).toBeUndefined();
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

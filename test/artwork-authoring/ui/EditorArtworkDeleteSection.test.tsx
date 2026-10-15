import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

import * as AsyncResult from "effect/reactivity/AsyncResult";
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	let result: unknown;
	return {
		navigate: vi.fn().mockResolvedValue(undefined),
		project,
		remove: vi.fn(async ({ onDeletedFn }: { readonly onDeletedFn: () => Promise<void> }) =>
			onDeletedFn(),
		),
		result,
	};
});

vi.mock("@effect/atom-react", () => ({
	scheduleTask: vi.fn(),
	useAtomSet: () => state.remove,
	useAtomValue: () => state.result,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
	const original = await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...original,
		useNavigate: () => state.navigate,
	};
});

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));

vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () =>
		createElement("span", {
			"data-ui": "EditorItemThumbnail",
		}),
}));

vi.mock("~/ui/ui/Button", () => {
	const Button = ({
		children,
		cursorIntent: _cursorIntent,
		...props
	}: Record<string, unknown> & {
		children?: ReactNode;
	}) => createElement("button", props, children);
	return {
		Button,
		DangerButton: Button,
		ButtonLink: ({
			children,
			params,
			search,
			to,
			...props
		}: Record<string, unknown> & {
			children?: ReactNode;
		}) =>
			createElement(
				"a",
				{
					...props,
					"data-params": JSON.stringify(params),
					"data-search": JSON.stringify(search),
					"data-to": to,
				},
				children,
			),
	};
});

import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { EditorArtworkDeleteSection } from "~/artwork-authoring/ui/EditorArtworkDeleteSection";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

beforeEach(() => {
	vi.clearAllMocks();
	state.result = AsyncResult.initial();
	state.project = {
		projectId: "project-one",
		title: editorTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: [
			...editorTestResources,
			{
				uid: "unused",
				title: "unused",
				type: "artwork",
				size: 1,
				version: "1",
			},
		],
	};
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const render = async (resourceUid: string) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => {
		root.render(
			<TranslationTestProvider>
				<EditorArtworkDeleteSection
					filter="unused"
					query="spare"
					resourceUid={resourceUid}
				/>
			</TranslationTestProvider>,
		);
	});
	return container;
};

describe("EditorArtworkDeleteSection", () => {
	it("confirms an eligible delete and replaces the dead detail with the artwork list", async () => {
		const project = state.project;
		if (project === undefined) throw new Error("Expected editor project fixture.");
		state.project = {
			...project,
			projectId: "project/one",
			resources: project.resources.map((resource) =>
				resource.uid === "unused"
					? {
							...resource,
							id: "unused/artwork",
						}
					: resource,
			),
		};
		const container = await render("unused/artwork");
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-ui="EditorArtworkDeleteOpen"]')
				?.click(),
		);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-ui="EditorArtworkDeleteConfirm"]')
				?.click(),
		);

		expect(state.remove).toHaveBeenCalledWith({
			expectedRevision: 0,
			resourceUid: "unused/artwork",
			onDeletedFn: expect.any(Function),
		});
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./artwork",
			params: {
				projectId: "project/one",
			},
			search: {
				filter: "unused",
				query: "spare",
			},
			replace: true,
		});
	});
});

// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { detectPlatform } from "@tanstack/react-hotkeys";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Form } from "~/item-authoring/ui/Form";

import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { IdentitySection } from "~/item-authoring/ui/IdentitySection";

import { ProductionSection } from "~/item-authoring/ui/ProductionSection";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { SectionId } from "~/item-authoring/type/SectionId";
import {
	createLine,
	createOutput,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

// Local draft/section wiring borrows open Shell admission; the actual-Shell suite owns command exclusion.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("~/project-authoring/fx/readProjectFx", () => ({
	readProjectFx: () => Effect.succeed(state.project),
}));

vi.mock("@effect/atom-react", async (importOriginal) => ({
	...(await importOriginal<typeof import("@effect/atom-react")>()),
	scheduleTask: vi.fn(),
	useAtomSet: () => state.saveItem,
	useAtomValue: () => state.canonical,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
	const original = await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...original,
		useLocation: () => "/desktop/studio/editor-test/editor/items/item/detail/identity",
		useMatches: () => "/desktop/studio/editor-test/editor/items/item/detail/identity",
		useNavigate: () => state.navigate,
		useRouter: () => sectionRouter,
	};
});

vi.mock("~/ui/ui/LinkButton", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/ui/ui/LinkButton")>()),
}));
vi.mock("~/ui/ui/LinkButtonLink", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/ui/ui/LinkButtonLink")>()),
	LinkButtonLink: ({
		children,
		search,
	}: {
		readonly children?: ReactNode;
		readonly search?: unknown;
	}) =>
		createElement(
			"a",
			{
				"data-search": JSON.stringify(search),
			},
			children,
		),
}));

vi.mock("~/ui/ui/Button", () => ({
	Button: ({ children, cursorIntent: _cursorIntent, ...props }: MockButtonProps) =>
		createElement(
			"button",
			{
				type: "button",
				...props,
			},
			children,
		),
}));
vi.mock("~/ui/ui/PrimaryButton", () => ({
	PrimaryButton: ({ children, cursorIntent: _cursorIntent, ...props }: MockButtonProps) =>
		createElement(
			"button",
			{
				type: "button",
				...props,
			},
			children,
		),
}));

vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: ({ children }: { readonly children?: ReactNode }) =>
		createElement("span", null, children),
}));

// Routed help has its own real-Router lifecycle proof; this fixture owns the authoring draft.
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

const state = vi.hoisted(() => {
	let canonical: Pick<ProjectPayloadSchema.Type, "config"> | undefined;
	let persisted: unknown;
	let project: ProjectPayloadSchema.Type | undefined;
	let unsavedSession:
		| {
				readonly saveFn: () => Promise<boolean>;
				readonly discardFn: () => void;
				readonly isDirtyFn: () => boolean;
				readonly isValidFn: () => boolean | Promise<boolean>;
		  }
		| undefined;
	return {
		canonical,
		navigate: vi.fn().mockResolvedValue(undefined),
		persisted,
		project,
		requestLeave: vi.fn().mockResolvedValue(true),
		saveItem: vi.fn(),
		unsavedSession,
	};
});

vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
	useEditorUnsavedChangesRegistration: (session: typeof state.unsavedSession) => {
		state.unsavedSession = session;
	},
}));
vi.mock("~/authoring-session/ui/useEditorUnsavedChangesOwner", () => ({
	useEditorUnsavedChangesOwner: () => ({
		requestLeaveFn: async () => {
			const allowed = await state.requestLeave();
			if (allowed && state.unsavedSession?.isDirtyFn()) state.unsavedSession.discardFn();
			return allowed;
		},
	}),
}));

const sectionRouter = {
	buildLocation: (input: object) => input,
	state: {
		location: {},
	},
	matchRoutes: () => [
		{
			routeId: "/desktop/studio/$projectId/editor/items/$itemUid/form",
			params: {
				projectId: state.project?.projectId,
				itemUid: "item:water",
			},
			search: {},
		},
	],
};

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(state.project),
}));

vi.mock("~/item-authoring/ui/useItemByUid", () => ({
	useItemByUid: () => state.persisted,
}));

vi.mock("~/tile-rendering/ui/ArtworkPreview", () => ({
	ArtworkPreview: () => null,
}));

vi.mock("~/authoring-form/ui/ResourceReferenceControl", () => ({
	ResourceReferenceControl: ({
		label,
		value,
		onChangeFn,
	}: {
		readonly label: string;
		readonly value: string;
		readonly onChangeFn: (value: string) => void;
	}) =>
		createElement("input", {
			"data-resource-label": label,
			value,
			onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
				onChangeFn(event.target.value),
		}),
}));
vi.mock("~/authoring-form/ui/ResourceAutocompleteField", () => ({
	ResourceAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));

vi.mock("~/authoring-form/ui/EditorItemAutocompleteField", () => ({
	EditorItemAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));
vi.mock("~/authoring-form/ui/EditorItemReferenceControl", () => ({
	EditorItemReferenceControl: ({
		error,
		label,
	}: {
		readonly error?: string;
		readonly label: string;
	}) =>
		createElement(
			"label",
			null,
			label,
			createElement("input", {
				"data-ui-invalid": error === undefined ? undefined : "true",
			}),
			error === undefined ? null : createElement("span", null, error),
		),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const projectFn = (): ProjectPayloadSchema.Type => {
	if (state.project === undefined) throw new Error("Expected project fixture.");
	return state.project;
};

const canonicalFn = (): Pick<ProjectPayloadSchema.Type, "config"> => {
	if (state.canonical === undefined) throw new Error("Expected canonical fixture.");
	return state.canonical;
};

const setFixtureItem = (item: ItemSchema.Type) => {
	const project = projectFn();
	const config = {
		...project.config,
		itemById: new Map(project.config.itemById).set(item.uid, item),
	};
	state.project = {
		...project,
		config,
	};
	if (canonicalFn().config === project.config)
		state.canonical = {
			config,
		};
};

const roots: Array<ReturnType<typeof createRoot>> = [];
const item: ItemSchema.Type = {
	maxQueueSize: 1,
	ui: "default",
	lines: [],

	uid: "item:water",

	title: "Water",
	description: "Fresh water.",
	artwork: {
		scale: 0.8,
		default: [
			"artwork:water",
		],
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	state.canonical = {
		config: prepareGameConfigFn({
			meta: {
				runtime: "mini",
				id: "editor-test",
				title: "Editor test",
				board: {
					width: 2,
					height: 2,
				},
			},
			resources: {
				hero: "hero",
			},
			start: {
				currentSpace: 0,
				spaces: [],
			},
			items: {
				[item.uid]: item,
			},
		}),
	};
	state.project = {
		projectId: "editor-test",
		revision: 1,
		title: "Editor test",
		createdAtMs: 1,
		updatedAtMs: 1,
		version: {
			major: 1,
			minor: 0,
		},
		resources: [],
		config: canonicalFn().config,
	};
	state.persisted = item;
	state.saveItem.mockResolvedValue(item);
	state.requestLeave.mockReset().mockResolvedValue(true);
	state.unsavedSession = undefined;
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const render = async (
	children: ReactNode,
	newItem = false,
	enableCapability?: OptionalCapability,
	productionLine?: {
		readonly uid: string;
	},
) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const renderSection = async (section: ReactNode, sectionId: SectionId = "identity") => {
		await act(async () => {
			root.render(
				<Form
					{...(newItem
						? {
								defaultTitle: "Dirty Bucket",
								create: true as const,
							}
						: {})}
					sectionId={sectionId}
					enableCapability={enableCapability}
					productionLineUid={productionLine?.uid}
					uid={item.uid}
				>
					{section}
				</Form>,
			);
		});
	};
	await renderSection(children);
	return {
		container,
		renderSection,
	};
};

const changeInput = async (input: HTMLInputElement, value: string) => {
	const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (valueSetter === undefined) throw new Error("Expected native input value setter.");
	await act(async () => {
		valueSetter.call(input, value);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

describe("item section form session", () => {
	it("freezes an open input Add portal during Save and accepts its selection after a failed save", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return <ProductionSection />;
		};
		const configured = ItemSchema.parse({
			...item,
			units: {
				amount: 2,
			},
			lines: [
				{
					uid: "line",
					title: "Existing",
					runtimeMs: 0,
					input: [],
					rules: [],
				},
			],
		});
		state.persisted = configured;
		setFixtureItem(configured);
		const { container } = await render(<Probe />);
		const title = container.querySelector<HTMLInputElement>('input[name="lines[0].title"]')!;
		await changeInput(title, "Changed before save");
		const add = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorInputsCollection"] [data-ui="EditorCollectionAdd"]',
		)!;
		await act(async () => add.click());
		const option = document.querySelector<HTMLButtonElement>(
			'[data-ui="ActionMenuOption"][data-ui-id="units-self"]',
		)!;
		expect(option).not.toBeNull();
		expect(container.contains(option)).toBe(false);
		let rejectSave!: (cause: Error) => void;
		const pending = new Promise<ItemSchema.Type>((_resolve, reject) => {
			rejectSave = reject;
		});
		state.saveItem.mockImplementation(() => pending);
		await act(async () => {
			add.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "s",
					code: "KeyS",
					bubbles: true,
					cancelable: true,
					metaKey: detectPlatform() === "mac",
					ctrlKey: detectPlatform() !== "mac",
				}),
			);
		});
		expect(state.saveItem).toHaveBeenCalledTimes(1);
		expect(container.querySelector("fieldset")?.disabled).toBe(true);
		await act(async () => option.click());
		expect(session!.form.state.values.lines![0]!.input).toEqual([]);
		expect(state.saveItem.mock.lastCall![0].item.lines[0].input).toEqual([]);
		await act(async () => {
			rejectSave(new Error("Save failed"));
			await pending.catch(() => undefined);
		});
		expect(container.querySelector("fieldset")?.disabled).toBe(false);
		await act(async () => option.click());
		expect(session!.form.state.values.lines![0]!.input).toEqual([
			expect.objectContaining({
				type: "units",
				units: {
					cost: 1,
					from: "self",
				},
			}),
		]);
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledTimes(2);
		expect(state.saveItem.mock.lastCall![0].item.lines[0].input).toHaveLength(1);
	});

	it("preserves an edited item deleted by MCP until the leave decision, without saving it", async () => {
		const { container, renderSection } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing item title input.");
		await changeInput(title, "Unpublished water title");
		expect(state.unsavedSession?.isDirtyFn()).toBe(true);

		state.persisted = undefined;
		state.project = {
			...projectFn(),
			revision: 2,
			config: {
				...projectFn().config,
				itemById: new Map(),
			},
		};
		await renderSection(<IdentitySection />);

		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Unpublished water title",
		);
		expect(
			container.querySelector('[data-ui="EditorItemDeletedNotice"]')?.textContent,
		).toContain("deleted");
		expect(container.querySelector('[data-ui="EditorItemNotFound"]')).toBeNull();
		const buttonFn = (label: string) =>
			[
				...container.querySelectorAll<HTMLButtonElement>("button"),
			].find((button) => button.textContent === label);
		expect(buttonFn("Save")?.disabled).toBe(true);
		expect(await state.unsavedSession?.isValidFn()).toBe(false);
		await act(async () => {
			expect(await state.unsavedSession?.saveFn()).toBe(false);
		});
		expect(state.saveItem).not.toHaveBeenCalled();

		state.requestLeave.mockResolvedValueOnce(false);
		await act(async () => {
			buttonFn("Discard")?.click();
			await Promise.resolve();
		});
		expect(state.navigate).not.toHaveBeenCalled();
		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Unpublished water title",
		);

		await act(async () => {
			buttonFn("Discard")?.click();
			await Promise.resolve();
		});
		expect(state.navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				from: "/desktop/studio/$projectId",
				to: "./editor/items/$itemUid/detail/$sectionId",
			}),
		);
		expect(container.querySelector('[data-ui="EditorItemNotFound"]')).not.toBeNull();
		expect(state.saveItem).not.toHaveBeenCalled();
	});

	it("selects and focuses the exact invalid control inside a nested outcome", async () => {
		const producerBase = createProducerItem({
			id: "producer",
			outcome: createOutput([
				{
					itemUid: item.uid,
				},
			]),
		});
		const producer = {
			...producerBase,
			lines: producerBase.lines.map((line) => ({
				...line,
				rules: [
					{
						type: "show" as const,
						when: [
							{
								type: "exists" as const,
								query: {
									distance: "far",
									selector: {
										type: "item" as const,
										itemUid: item.uid,
									},
								},
							},
						],
					},
					{
						type: "show" as const,
						when: [
							{
								type: "exists" as const,
								query: {
									distance: "far",
									selector: {
										type: "item" as const,
										itemUid: "",
									},
								},
							},
						],
					},
				],
			})),
		} satisfies ItemSchema.Type;
		state.persisted = producer;
		setFixtureItem(item);
		setFixtureItem(producer);
		const { container, renderSection } = await render(<ProductionSection />);
		await renderSection(<ProductionSection />, "production");
		const addOutputSet = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorOutcomeSetsCollection"] [data-ui="EditorCollectionAdd"]',
		);
		const saveButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		if (addOutputSet === null || saveButton === undefined)
			throw new Error("Missing nested outcome controls.");

		await act(async () => addOutputSet.click());
		const addRoll = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorRollsCollection"] [data-ui="EditorCollectionAdd"]',
		);
		if (addRoll === null) throw new Error("Missing add roll control.");
		await act(async () => addRoll.click());
		const guaranteed = document.querySelector<HTMLButtonElement>(
			'[data-ui="ActionMenuOption"][data-ui-id="guaranteed"]',
		);
		if (guaranteed === null) throw new Error("Missing Guaranteed roll option.");
		await act(async () => guaranteed.click());
		const addDrop = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorOutcomesCollection"] [data-ui="EditorCollectionAdd"]',
		);
		if (addDrop === null) throw new Error("Missing add drop control.");
		await act(async () => {
			saveButton.click();
			await Promise.resolve();
		});
		const emptyOutcomes = container.querySelector<HTMLInputElement>(
			'input[placeholder="Search outcomes…"]',
		);
		expect(emptyOutcomes?.disabled).toBe(true);
		expect(emptyOutcomes?.dataset.uiInvalid).toBe("true");

		await act(async () => addDrop.click());
		const itemOutcome = document.querySelector<HTMLButtonElement>(
			'[data-ui="ActionMenuOption"][data-ui-id="drop-local"]',
		);
		if (itemOutcome === null) throw new Error("Missing local drop outcome option.");
		await act(async () => itemOutcome.click());
		await act(async () => {
			saveButton.click();
			await Promise.resolve();
		});

		const invalid = container.querySelector<HTMLInputElement>('input[data-ui-invalid="true"]');
		expect(invalid).not.toBeNull();
		await act(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => resolve());
				}),
		);
		expect(document.activeElement).toBe(invalid);
	});

	it("opens the exact graph line by immutable UID independently of its siblings", async () => {
		const common = {
			...createProducerItem({
				id: item.uid,
				lines: [
					{
						...createLine({
							uid: "first-line",
						}),
						title: "First",
					},
					{
						...createLine({
							uid: "second-line",
						}),
						title: "Second",
					},
				],
			}),
			uid: item.uid,
		};
		state.persisted = common;
		setFixtureItem(common);
		const { container } = await render(<ProductionSection />, false, undefined, {
			uid: "second-line",
		});
		expect(
			container.querySelector<HTMLInputElement>('input[name="lines[1].title"]')?.value,
		).toBe("Second");
		expect(container.querySelector('input[name="lines[0].title"]')).toBeNull();
	});
});

vi.mock("~/translation/ui/useTranslator", () => {
	const translator = {
		textFn: (key: string) => key,
	};
	return {
		useTranslator: () => translator,
	};
});

it("generates a fresh UID when duplicating a production line", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = () => {
		session = useFormSession();
		return <ProductionSection />;
	};
	const configured = createProducerItem({
		id: item.uid,
		lines: [
			createLine({
				uid: "line:original",
				default: true,
			}),
		],
	});
	state.persisted = configured;
	setFixtureItem(configured);
	const { container } = await render(<Probe />);
	const duplicate = container.querySelector<HTMLButtonElement>(
		'[data-ui="EditorProductionLinesCollection"] [data-ui="EditorCollectionDuplicate"]',
	);
	if (duplicate === null) throw new Error("Missing duplicate line control.");
	await act(async () => duplicate.click());
	const duplicateUid = session?.form.state.values.lines?.[1].uid;
	expect(duplicateUid).toBeTruthy();
	expect(session?.form.state.values.lines?.[0].default).toBe(true);
	expect(session?.form.state.values.lines?.[1].default).toBe(false);
	expect(duplicateUid).not.toBe("line:original");
	expect(session?.form.state.values.lines?.[0].uid).toBe("line:original");
	const savedUid = session?.form.state.values.lines?.[1].uid;
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
	expect(state.saveItem.mock.lastCall?.[0].item.lines[1].uid).toBe(savedUid);
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: (target: object, replace = false) =>
			state.navigate({
				...target,
				...(replace
					? {
							replace: true,
						}
					: {}),
			}),
		discardFn: async (target: object) => {
			if (!(await state.requestLeave())) return;
			if (state.unsavedSession?.isDirtyFn()) state.unsavedSession.discardFn();
			await state.navigate({
				...target,
				replace: true,
			});
		},
	}),
}));

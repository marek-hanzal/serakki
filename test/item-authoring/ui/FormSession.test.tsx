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
import { match } from "ts-pattern";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Form } from "~/item-authoring/ui/Form";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ProjectResourceUrlProvider";
import { ArtworkSection } from "~/item-authoring/ui/ArtworkSection";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { IdentitySection } from "~/item-authoring/ui/IdentitySection";
import { TimerSection } from "~/item-authoring/ui/TimerSection";
import { UnitsSection } from "~/item-authoring/ui/UnitsSection";
import { MergesSection } from "~/item-authoring/ui/MergesSection";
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

const changeTextArea = async (input: HTMLTextAreaElement, value: string) => {
	const valueSetter = Object.getOwnPropertyDescriptor(
		HTMLTextAreaElement.prototype,
		"value",
	)?.set;
	if (valueSetter === undefined) throw new Error("Expected native textarea value setter.");
	await act(async () => {
		valueSetter.call(input, value);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

const completeFirstProductionLine = async (container: HTMLElement) => {
	const title = container.querySelector<HTMLInputElement>('input[name="lines[0].title"]');
	const description = container.querySelector<HTMLTextAreaElement>(
		'textarea[name="lines[0].description"]',
	);
	if (title === null || description === null)
		throw new Error("Missing new production line identity fields.");
	await changeInput(title, "Test production line");
	await changeTextArea(description, "Produces the test outcome.");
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

	it("saves multiline keyword edits and clears them without changing Description", async () => {
		state.saveItem.mockImplementation(async ({ item: saved }) => {
			state.persisted = saved;
			setFixtureItem(saved);
			return saved;
		});
		const { container, renderSection } = await render(<IdentitySection />);
		const keywordsFn = () => {
			const input = container.querySelector<HTMLTextAreaElement>('textarea[name="keywords"]');
			if (input === null) throw new Error("Missing Keywords field");
			return input;
		};
		const saveButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		if (saveButton === undefined) throw new Error("Missing Save action");
		await changeTextArea(keywordsFn(), "  currency\ncoins money  ");
		await act(async () => saveButton.click());
		expect(state.saveItem.mock.lastCall?.[0].item).toMatchObject({
			keywords: "currency\ncoins money",
			description: item.description,
		});
		await renderSection(<IdentitySection />);
		expect(keywordsFn().value).toBe("currency\ncoins money");
		await changeTextArea(keywordsFn(), "   ");
		await act(async () => saveButton.click());
		expect(state.saveItem.mock.lastCall?.[0].item).not.toHaveProperty("keywords");
		expect(state.saveItem.mock.lastCall?.[0].item.description).toBe(item.description);
	});

	it("renders artwork on direct Clock entry and follows unsaved overlay changes", async () => {
		state.project = {
			...projectFn(),
			resources: [
				"artwork:water",
				"artwork:overlay",
			].map((uid) => ({
				uid,
				title: uid,
				type: "artwork" as const,
				size: 1,
				version: "1",
			})),
		};
		const ArtworkEditProbe = () => {
			const { form } = useFormSession();
			return (
				<button
					type="button"
					onClick={() =>
						form.setFieldValue(
							"artwork.default[1]",
							form.state.values.artwork.default[1] === "" ? "artwork:overlay" : "",
						)
					}
				>
					Toggle overlay
				</button>
			);
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				<ProjectResourceUrlProvider>
					<Form
						uid={item.uid}
						sectionId="interval"
					>
						<ArtworkEditProbe />
					</Form>
				</ProjectResourceUrlProvider>,
			);
		});
		const headerResourcesFn = () =>
			Array.from(
				container.querySelectorAll<HTMLImageElement>(
					'[data-ui="EditorItemHeaderTitle"] img',
				),
				(image) => JSON.parse(new URL(image.src).searchParams.get("resourceUid") ?? "null"),
			);
		expect(headerResourcesFn()).toEqual([
			"artwork:water",
		]);
		const toggle = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Toggle overlay",
		);
		if (toggle === undefined) throw new Error("Missing artwork edit probe.");
		await act(async () => toggle.click());
		expect(headerResourcesFn()).toEqual([
			"artwork:water",
			"artwork:overlay",
		]);
		await act(async () => toggle.click());
		expect(headerResourcesFn()).toEqual([
			"artwork:water",
		]);
		expect(state.saveItem).not.toHaveBeenCalled();
	});

	it("returns to the current section after shortcut Save and Discard", async () => {
		const { container, renderSection } = await render(<IdentitySection />);
		await renderSection(<IdentitySection />, "interval");
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing title input");
		await changeInput(title, "Changed");
		const buttonFn = (label: string) =>
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === label);
		await act(async () => {
			title.dispatchEvent(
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
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				from: "/desktop/studio/$projectId",
				to: "./editor/items/$itemUid/detail/$sectionId",
				params: expect.objectContaining({
					sectionId: "interval",
				}),
			}),
		);
		const saves = state.saveItem.mock.calls.length;
		state.navigate.mockClear();
		await changeInput(title, "Discarded");
		await act(async () => {
			buttonFn("Discard")?.click();
		});
		expect(state.navigate).toHaveBeenCalledTimes(1);
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					sectionId: "interval",
				}),
			}),
		);
		expect(state.saveItem).toHaveBeenCalledTimes(saves);
	});

	it("edits and disables Units on its own page without changing other item settings", async () => {
		const configured = ItemSchema.parse({
			...item,
			units: {
				amount: 3,
			},
		});
		state.persisted = configured;
		setFixtureItem(configured);
		const { container, renderSection } = await render(<UnitsSection />);
		await renderSection(<UnitsSection />, "units");
		const units = container.querySelector<HTMLInputElement>('input[name="units.amount"]');
		if (units === null) throw new Error("Missing Units field on Units page.");
		await changeInput(units, "5");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item).toMatchObject({
			units: {
				amount: 5,
			},
			title: configured.title,
		});
		const disable = container.querySelector<HTMLButtonElement>(
			'[data-ui="ItemSectionDisableControl"]',
		);
		if (disable === null) throw new Error("Missing Units disable control.");
		await act(async () => disable.click());
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.units).toBeUndefined();
	});
	it.each([
		"production",
	] as const)("keeps the detail %s enable intent local until Save", async (capability) => {
		const configured = ItemSchema.parse({
			...item,
			lines: [],
		});
		state.persisted = configured;
		setFixtureItem(configured);
		const { container, renderSection } = await render(<IdentitySection />, false, capability);
		expect(state.saveItem).not.toHaveBeenCalled();
		if (capability === "production") {
			await renderSection(<ProductionSection />, "production");
			await completeFirstProductionLine(container);
		}
		await act(async () => {
			[
				...container.querySelectorAll("button"),
			]
				.find((button) => button.textContent === "Save")
				?.click();
		});
		const saved = state.saveItem.mock.lastCall?.[0].item;
		expect(saved.lines).toHaveLength(1);
	});

	it("keeps an asset-origin draft seed in routed section links", async () => {
		state.persisted = undefined;
		const { container } = await render(<IdentitySection />, true);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing seeded title field");
		expect(title.value).toBe("Dirty Bucket");
		await changeInput(title, "Washed Bucket");
		expect(state.saveItem).not.toHaveBeenCalled();
		const artworkLink = [
			...container.querySelectorAll<HTMLAnchorElement>("a"),
		].find((link) => link.textContent === "Artwork");
		if (artworkLink === undefined) throw new Error("Missing Artwork section link.");

		expect(JSON.parse(artworkLink.dataset.search ?? "null")).toMatchObject({
			defaultTitle: "Dirty Bucket",
			create: true,
		});
	});

	it("saves a valid untouched new item draft", async () => {
		state.persisted = undefined;
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		const { container } = await render(<IdentitySection />, true);
		const saveButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		if (saveButton === undefined) throw new Error("Missing item Save action.");

		expect(saveButton.disabled).toBe(false);
		await act(async () => {
			saveButton.click();
			await Promise.resolve();
		});

		expect(state.saveItem).toHaveBeenCalledWith(
			expect.objectContaining({
				item: expect.objectContaining({
					uid: item.uid,
					title: "Dirty Bucket",
				}),
			}),
		);
		expect(state.navigate).toHaveBeenCalledOnce();
	});

	it("locks the item draft for the pending save snapshot and unlocks after failure", async () => {
		let rejectSave!: (cause: Error) => void;
		state.saveItem.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					rejectSave = reject;
				}),
		);
		const { container } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing title input.");
		await changeInput(title, "Pending item title");
		const save = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		await act(async () => save?.click());
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(title.matches(":disabled")).toBe(true);
		expect(state.saveItem.mock.calls[0]?.[0].item.title).toBe("Pending item title");
		await act(async () => rejectSave(new Error("Save failed")));
		expect(title.matches(":disabled")).toBe(false);
		expect(title.value).toBe("Pending item title");
		expect(state.navigate).not.toHaveBeenCalled();
		state.navigate.mockImplementationOnce(() => new Promise<void>(() => undefined));
		await changeInput(title, "Retry item title");
		await act(async () => save?.click());
		expect(state.saveItem).toHaveBeenLastCalledWith(
			expect.objectContaining({
				item: expect.objectContaining({
					title: "Retry item title",
				}),
			}),
		);
		expect(state.navigate).toHaveBeenCalledOnce();
		expect(title.matches(":disabled")).toBe(false);
	});

	it("keeps the persisted artwork scale in the form and saves the edited ratio", async () => {
		const scaledItem = {
			...item,
			artwork: {
				...item.artwork,
				scale: 0.65,
			},
		};
		state.persisted = scaledItem;
		const { container } = await render(<ArtworkSection />);
		const scale = container.querySelector<HTMLInputElement>('input[name="artwork.scale"]');
		if (scale === null) throw new Error("Missing artwork scale control.");
		expect(scale.value).toBe("0.65");
		await changeInput(scale, "0.9");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.saveItem.mock.calls[0]?.[0].item.artwork).toEqual({
			...item.artwork,
			scale: 0.9,
		});
		expect(scaledItem.artwork.scale).toBe(0.65);
	});

	it("preserves a saved effect through form edits and removes it without retaining hidden values", async () => {
		const effect = {
			artworkUid: "artwork:light",
			color: "#FFD48A",
			scale: 1.75,
			intensity: 0.6,
			offsetX: 15,
			offsetY: -20,
			blend: "screen" as const,
		};
		state.persisted = {
			...item,
			artwork: {
				...item.artwork,
				effect,
			},
		};
		const { container, renderSection } = await render(<ArtworkSection />);
		state.saveItem.mockImplementation(async ({ item: saved }) => {
			state.persisted = saved;
			setFixtureItem(saved);
			await renderSection(<ArtworkSection />);
			return saved;
		});
		const inputFn = (name: string) => {
			const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`);
			if (input === null) throw new Error(`Missing effect input ${name}.`);
			return input;
		};
		expect(inputFn("artwork.effect.color").value).toBe(effect.color);
		expect(inputFn("artwork.effect.scale").value).toBe("1.75");
		expect(inputFn("artwork.effect.offsetX").value).toBe("15");
		expect(inputFn("artwork.effect.offsetY").value).toBe("-20");
		await changeInput(inputFn("artwork.scale"), "0.7");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.artwork).toEqual({
			...item.artwork,
			scale: 0.7,
			effect,
		});
		await renderSection(<ArtworkSection />);
		expect(inputFn("artwork.scale").value).toBe("0.7");
		await changeInput(inputFn("artwork.effect.color"), "#66CCFF");
		await changeInput(inputFn("artwork.effect.intensity"), "0.4");
		await changeInput(inputFn("artwork.effect.offsetX"), "-12.5");
		await changeInput(inputFn("artwork.effect.offsetY"), "25");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.artwork.scale).toBe(0.7);
		expect(state.saveItem.mock.lastCall?.[0].item.artwork.effect).toEqual({
			...effect,
			color: "#66CCFF",
			intensity: 0.4,
			offsetX: -12.5,
			offsetY: 25,
		});
		await renderSection(<ArtworkSection />);
		const remove = container.querySelector<HTMLButtonElement>('button[title="Remove effect"]');
		if (remove === null) throw new Error("Missing remove effect action.");
		await act(async () => remove.click());
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.artwork).not.toHaveProperty("effect");
		await renderSection(<ArtworkSection />);
		expect(inputFn("artwork.scale").value).toBe("0.7");
	});

	it("keeps the unsaved-leave Save persistence-only while ordinary Save owns navigation", async () => {
		const { container } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null || state.unsavedSession === undefined)
			throw new Error("Missing item form.");

		await changeInput(title, "Saved without leaving");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.navigate).not.toHaveBeenCalled();

		await changeInput(title, "Saved and leave");
		const saveButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		await act(async () => {
			saveButton?.click();
			await Promise.resolve();
		});
		expect(state.saveItem).toHaveBeenCalledTimes(2);
		expect(state.saveItem).toHaveBeenLastCalledWith(
			expect.objectContaining({
				item: expect.objectContaining({
					uid: item.uid,
					title: "Saved and leave",
				}),
			}),
		);
		expect(state.navigate).toHaveBeenCalledOnce();
	});

	it("discards the local draft and returns an existing item to detail without saving", async () => {
		const { container } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing item title input.");

		await changeInput(title, "Discarded title");
		const discardButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Discard");
		if (discardButton === undefined) throw new Error("Missing item Discard action.");
		await act(async () => {
			discardButton.click();
			await Promise.resolve();
		});

		expect(title.value).toBe("Water");
		expect(state.saveItem).not.toHaveBeenCalled();
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./editor/items/$itemUid/detail/$sectionId",
			params: {
				projectId: "editor-test",
				itemUid: item.uid,
				sectionId: "identity",
			},
			replace: true,
		});
	});

	it("keeps a dirty item form mounted when Discard is canceled", async () => {
		const { container } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing item title input.");
		await changeInput(title, "Keep this title");
		state.requestLeave.mockResolvedValueOnce(false);

		await act(async () => {
			[
				...container.querySelectorAll("button"),
			]
				.find((button) => button.textContent === "Discard")
				?.click();
			await Promise.resolve();
		});

		expect(state.requestLeave).toHaveBeenCalledWith();
		expect(title.value).toBe("Keep this title");
		expect(state.navigate).not.toHaveBeenCalled();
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

	it("retains the local draft across routed section replacement", async () => {
		const { container, renderSection } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing item title input.");

		await changeInput(title, "Changed water");
		title.blur();
		await act(async () =>
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "a",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				from: "/desktop/studio/$projectId",
				to: "./editor/items/$itemUid/form/$sectionId",
				params: {
					projectId: "editor-test",
					itemUid: item.uid,
					sectionId: "artwork",
				},
			}),
		);
		expect(state.saveItem).not.toHaveBeenCalled();
		expect(state.requestLeave).not.toHaveBeenCalled();
		await renderSection(<div>Artwork section</div>, "artwork");
		await renderSection(<IdentitySection />, "identity");

		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Changed water",
		);
	});

	it("keeps the invalid merge selected when validation returns to its section", async () => {
		const itemWithMerges: ItemSchema.Type = {
			...item,
			merge: [
				{
					action: "consume",
					effect: "keep",
					target: {
						itemUid: item.uid,
						type: "item",
					},
				},
				{
					action: "use",
					effect: "remove",
					target: {
						itemUid: item.uid,
						type: "item",
					},
				},
			],
		};
		state.persisted = itemWithMerges;
		setFixtureItem(itemWithMerges);
		const InvalidMergeProbe = () => {
			const { form } = useFormSession();
			return (
				<button
					type="button"
					onClick={() => form.setFieldValue("merge[1].target.itemUid", "")}
				>
					Invalidate second merge
				</button>
			);
		};
		const { container } = await render(<InvalidMergeProbe />);

		await act(async () => {
			[
				...container.querySelectorAll("button"),
			]
				.find((button) => button.textContent === "Invalidate second merge")
				?.click();
		});
		const saveButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		await act(async () => {
			saveButton?.click();
			await Promise.resolve();
		});

		expect(state.saveItem).not.toHaveBeenCalled();
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./editor/items/$itemUid/form/$sectionId",
			params: {
				projectId: "editor-test",
				itemUid: item.uid,
				sectionId: "merges",
			},
			search: {
				merge: 1,
			},
		});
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
		expect(emptyOutcomes?.closest("label")?.textContent).toContain("Add at least one outcome.");
		const selectedCollectionLabels = Array.from(
			container.querySelectorAll<HTMLInputElement>("input"),
		).map((input) => input.value);
		expect(selectedCollectionLabels).toContain("Rule 1 — Show");
		expect(selectedCollectionLabels).not.toContain("Rule 2 — Show");
		expect(container.textContent).not.toContain("Select an item.");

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
		expect(invalid?.closest("label")?.textContent).toContain("Select an item.");
		await act(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => resolve());
				}),
		);
		expect(document.activeElement).toBe(invalid);
	});

	it.each([
		"merges",
		"production",
		"lifetime",
		"interval",
	] as const)(
		"disables all %s only in the draft until Save and preserves the other capabilities",
		async (capability) => {
			const configured = ItemSchema.parse({
				...item,
				maxQueueSize: 4,
				units: {
					amount: 3,
				},
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 2000,
				},
				interval: {
					intervalMs: 1500,
				},
				lines: [
					createLine({
						uid: "line:first",
					}),
					createLine({
						uid: "line:second",
					}),
				],
				merge: [
					{
						action: "consume",
						effect: "keep",
						target: {
							type: "item",
							itemUid: item.uid,
						},
					},
					{
						action: "use",
						effect: "remove",
						target: {
							type: "item",
							itemUid: item.uid,
						},
					},
				],
			});
			state.persisted = configured;
			setFixtureItem(configured);
			const section = {
				merges: <MergesSection />,
				production: <ProductionSection />,
				lifetime: <TimerSection kind="lifetime" />,
				interval: <TimerSection kind="interval" />,
			}[capability];
			const { container, renderSection } = await render(section);
			await renderSection(section, capability);
			const disable = container.querySelector<HTMLButtonElement>(
				'[data-ui="EditorSectionBar"] [data-ui="ItemSectionDisableControl"]',
			);
			if (disable === null) throw new Error("Missing disable capability control.");
			expect(
				container.querySelectorAll('[data-ui="ItemSectionDisableControl"]'),
			).toHaveLength(1);
			const timerLines = match(capability)
				.with("lifetime", () => "EditorLifetimeLinesCollection")
				.with("interval", () => "EditorIntervalLinesCollection")
				.otherwise(() => undefined);
			if (timerLines !== undefined)
				expect(container.querySelector(`[data-ui="${timerLines}"]`)).not.toBeNull();
			await act(async () => disable.click());
			if (timerLines !== undefined)
				expect(container.querySelector(`[data-ui="${timerLines}"]`)).toBeNull();
			expect(state.saveItem).not.toHaveBeenCalled();
			expect(state.persisted).toBe(configured);
			await act(async () => {
				await state.unsavedSession?.saveFn();
			});
			expect(state.saveItem).toHaveBeenLastCalledWith(
				expect.objectContaining({
					item: expect.objectContaining({
						uid: configured.uid,
						maxQueueSize: configured.maxQueueSize,
						lifetime: capability === "lifetime" ? undefined : configured.lifetime,
						interval: capability === "interval" ? undefined : configured.interval,
						units: configured.units,
						lines: capability === "production" ? [] : configured.lines,
						merge: capability === "merges" ? undefined : configured.merge,
					}),
				}),
			);
		},
	);

	it("adds production to a passive Common through the ordinary line editor", async () => {
		const { container } = await render(<ProductionSection />);
		const addLine = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorProductionLinesCollection"] [data-ui="EditorCollectionAdd"]',
		);
		if (addLine === null) throw new Error("Missing add production line control.");
		await act(async () => addLine.click());
		expect(
			container.querySelector<HTMLInputElement>('[data-ui="EditorInputsCollection"] input')
				?.value,
		).toBe("");
		expect(
			container.querySelector<HTMLButtonElement>(
				'[data-ui="EditorInputsCollection"] [data-ui="EditorCollectionRemove"]',
			)?.disabled,
		).toBe(true);
		await completeFirstProductionLine(container);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenLastCalledWith(
			expect.objectContaining({
				item: expect.objectContaining({
					lines: [
						expect.objectContaining({
							default: true,
							input: [],
						}),
					],
				}),
			}),
		);
	});
	it("saves a passive Common after removing its last production line", async () => {
		const common = {
			...createProducerItem({
				id: item.uid,
			}),
			uid: item.uid,
		};
		state.persisted = common;
		setFixtureItem(common);
		const { container } = await render(<ProductionSection />);
		const removeLine = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorProductionLinesCollection"] [data-ui="EditorCollectionRemove"]',
		);
		if (removeLine === null) throw new Error("Missing remove line control.");
		await act(async () => removeLine.click());
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenLastCalledWith(
			expect.objectContaining({
				item: expect.objectContaining({
					lines: [],
				}),
			}),
		);
	});

	it("saves and clears optional line artwork without changing the owning item's artwork", async () => {
		state.saveItem.mockImplementation(async ({ item }: { item: ItemSchema.Type }) => {
			state.persisted = item;
			setFixtureItem(item);
			return item;
		});
		const common = {
			...createProducerItem({
				id: item.uid,
			}),
			uid: item.uid,
		};
		state.persisted = common;
		setFixtureItem(common);
		const { container, renderSection } = await render(<ProductionSection />);
		const artwork = container.querySelector<HTMLInputElement>(
			'input[data-resource-label="Artwork"]',
		);
		if (artwork === null) throw new Error("Missing line artwork control.");
		await changeInput(artwork, "line-artwork");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.lines[0].artwork).toBe("line-artwork");
		expect(state.saveItem.mock.lastCall?.[0].item.artwork).toEqual(common.artwork);
		await renderSection(<ProductionSection />);
		const clearArtwork = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorLineArtworkClear"]',
		);
		if (clearArtwork === null) throw new Error("Missing clear line artwork control.");
		await act(async () => clearArtwork.click());
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(
			JSON.parse(JSON.stringify(state.saveItem.mock.lastCall?.[0].item)).lines[0],
		).not.toHaveProperty("artwork");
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

	it("preserves the immutable line UID when its title changes", async () => {
		const sibling = createLine({
			uid: "line:second",
		});
		const common = {
			...createProducerItem({
				id: item.uid,
				lines: [
					{
						...createLine({
							uid: "custom-id",
						}),
						title: "Original Title",
					},
					sibling,
				],
			}),
			uid: item.uid,
		};
		state.persisted = common;
		setFixtureItem(common);
		const { container } = await render(<ProductionSection />);
		const title = container.querySelector<HTMLInputElement>('input[name="lines[0].title"]');
		if (title === null) throw new Error("Missing line title field.");
		await changeInput(title, "Next Title");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.lines).toEqual([
			{
				...common.lines[0],
				title: "Next Title",
			},
			sibling,
		]);
	});

	it("separates manual and automatic line editing without changing their shared form order", async () => {
		state.saveItem.mockImplementation(async ({ item }: { item: ItemSchema.Type }) => {
			state.persisted = item;
			setFixtureItem(item);
			return item;
		});
		const common = ItemSchema.parse({
			...createProducerItem({
				id: item.uid,
			}),
			uid: item.uid,
			lifetime: {
				enable: true,
				rules: [],
				durationMs: 10000,
			},
			interval: {
				intervalMs: 5000,
			},
			lines: [
				createLine({
					uid: "line:first",
					default: true,
				}),
				createLine({
					uid: "line:second",
					default: false,
					trigger: "clock-interval",
				}),
			],
		});
		state.persisted = common;
		setFixtureItem(common);
		const { container, renderSection } = await render(<ProductionSection />);
		expect(container.querySelector('input[name="lines[0].title"]')).not.toBeNull();
		expect(container.querySelector('input[name="lines[1].title"]')).toBeNull();
		expect(container.querySelector('input[name="lines[0].weight"]')).toBeNull();
		await renderSection(<TimerSection kind="interval" />, "interval");
		expect(container.querySelector('input[name="lines[0].title"]')).toBeNull();
		expect(container.querySelector('input[name="lines[1].title"]')).not.toBeNull();
		const clockTitle = container.querySelector<HTMLInputElement>(
			'input[name="lines[1].title"]',
		);
		if (clockTitle === null) throw new Error("Missing automatic line title field.");
		await changeInput(clockTitle, "");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					sectionId: "interval",
				}),
			}),
		);
		await changeInput(clockTitle, common.lines[1].title);
		const weight = container.querySelector<HTMLInputElement>('input[name="lines[1].weight"]');
		if (weight === null) throw new Error("Missing line weight field.");
		await changeInput(weight, "7");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem.mock.lastCall?.[0].item.lines[0].trigger).toBe("manual");
		expect(state.saveItem.mock.lastCall?.[0].item.lines[1].weight).toBe(7);
		await renderSection(<TimerSection kind="interval" />, "interval");
		const remove = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorIntervalLinesCollection"] [data-ui="EditorCollectionRemove"]',
		);
		if (remove === null) throw new Error("Missing automatic line remove control.");
		await act(async () => remove.click());
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(
			state.saveItem.mock.lastCall?.[0].item.lines.map(
				(line: ItemSchema.Type["lines"][number]) => line.uid,
			),
		).toEqual([
			"line:first",
		]);
	});

	it("adds an Interval line with instant production and no manual Default", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return <TimerSection kind="interval" />;
		};
		const scheduled = ItemSchema.parse({
			...item,
			interval: {
				intervalMs: 5000,
			},
		});
		state.persisted = scheduled;
		setFixtureItem(scheduled);
		const { container } = await render(<Probe />);
		const add = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorIntervalLinesCollection"] [data-ui="EditorCollectionAdd"]',
		);
		if (add === null) throw new Error("Missing Interval line add control.");
		await act(async () => add.click());
		expect(
			session?.form.state.values.lines?.map((line) => [
				line.trigger,
				line.default,
				line.runtimeMs,
			]),
		).toEqual([
			[
				"clock-interval",
				false,
				0,
			],
		]);
	});

	it("adds a Lifetime line with instant production", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return <TimerSection kind="lifetime" />;
		};
		const scheduled = ItemSchema.parse({
			...item,
			lifetime: {
				durationMs: 10_000,
				enable: true,
				rules: [],
			},
		});
		state.persisted = scheduled;
		setFixtureItem(scheduled);
		const { container } = await render(<Probe />);
		const add = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorLifetimeLinesCollection"] [data-ui="EditorCollectionAdd"]',
		);
		if (add === null) throw new Error("Missing Lifetime line add control.");
		await act(async () => add.click());
		expect(session?.form.state.values.lines).toEqual([
			expect.objectContaining({
				trigger: "item-termination",
				terminationCause: "expired",
				default: false,
				runtimeMs: 0,
			}),
		]);
	});

	it.each([
		"edited",
		"blurred",
	] as const)(
		"preserves %s item session freshness through MCP refresh, discard and save",
		async (interaction) => {
			let project = {
				...projectFn(),
				revision: 1,
			};
			state.project = project;
			const { container, renderSection } = await render(<IdentitySection />);
			const publishItem = async (canonical: ItemSchema.Type) => {
				project = {
					...project,
					revision: project.revision + 1,
					config: {
						...project.config,
						itemById: new Map([
							[
								canonical.uid,
								canonical,
							],
						]),
					},
				};
				state.project = project;
				state.persisted = canonical;
				await renderSection(<IdentitySection />);
			};
			await publishItem({
				...item,
				title: "First MCP title",
			});
			const titleFn = () => {
				const input = container.querySelector<HTMLInputElement>('input[name="title"]');
				if (input === null) throw new Error("Missing item title input.");
				return input;
			};
			expect(titleFn().value).toBe("First MCP title");
			if (interaction === "edited") await changeInput(titleFn(), "Local title");
			else
				await act(async () => {
					titleFn().focus();
					titleFn().blur();
				});
			await publishItem({
				...item,
				description: "Second MCP description",
			});
			if (interaction === "blurred") {
				expect(titleFn().value).toBe(item.title);
				await changeInput(titleFn(), "Local title");
			}
			state.saveItem.mockImplementation(async ({ expectedRevision, item: candidate }) => {
				if (expectedRevision !== project.revision) throw new Error("Stale draft");
				await publishItem(candidate);
				return candidate;
			});
			if (interaction === "edited") {
				let saving: Promise<boolean> | undefined;
				await act(async () => {
					saving = state.unsavedSession?.saveFn();
				});
				const cancel = container.querySelector<HTMLButtonElement>(
					'[data-ui="EditorDraftConflictDialog"] button',
				);
				if (cancel === null) throw new Error("Missing conflict confirmation.");
				await act(async () => cancel.click());
				expect(await saving).toBe(false);
				expect(state.saveItem).not.toHaveBeenCalled();
			} else
				await act(async () => {
					expect(await state.unsavedSession?.saveFn()).toBe(true);
				});
			if (interaction === "blurred")
				expect(state.saveItem).toHaveBeenLastCalledWith(
					expect.objectContaining({
						expectedRevision: 3,
						item: expect.objectContaining({
							title: "Local title",
							description: "Second MCP description",
						}),
					}),
				);
			expect(titleFn().value).toBe("Local title");
			await act(async () => state.unsavedSession?.discardFn());
			await changeInput(titleFn(), "Saved title");
			await act(async () => {
				await state.unsavedSession?.saveFn();
			});
			expect(state.saveItem).toHaveBeenLastCalledWith(
				expect.objectContaining({
					expectedRevision: interaction === "edited" ? 3 : 4,
					item: expect.objectContaining({
						description: "Second MCP description",
					}),
				}),
			);
			await changeInput(titleFn(), "Saved again");
			await act(async () => {
				await state.unsavedSession?.saveFn();
			});
			expect(state.saveItem).toHaveBeenLastCalledWith(
				expect.objectContaining({
					expectedRevision: interaction === "edited" ? 4 : 5,
				}),
			);
		},
	);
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

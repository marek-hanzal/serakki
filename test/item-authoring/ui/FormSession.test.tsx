import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { timeConditions } from "~test/condition/support/timeConditions";
// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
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
import { ConditionsSection } from "~/item-authoring/ui/ConditionsSection";
import { ItemCountersControl } from "~/item-authoring/ui/ItemCountersControl";
import { ReactionsSection } from "~/item-authoring/ui/ReactionsSection";

import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { IdentitySection } from "~/item-authoring/ui/IdentitySection";

import { ProductionSection } from "~/item-authoring/ui/ProductionSection";
import { TimerSection } from "~/item-authoring/ui/TimerSection";
import { InteractionsSection } from "~/item-authoring/ui/InteractionsSection";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { SectionId } from "~/item-authoring/type/SectionId";

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

// Local draft/section wiring borrows open Shell admission; the actual-Shell suite owns command exclusion.
vi.mock("~/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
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
		useLocation: () => "/desktop/studio/studio-test/items/item/detail/identity",
		useMatches: () => "/desktop/studio/studio-test/items/item/detail/identity",
		useNavigate: () => state.navigate,
		useRouter: () => sectionRouter,
		useRouterState: ({
			select,
		}: {
			readonly select: (router: typeof sectionRouter.state) => unknown;
		}) => select(sectionRouter.state),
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

vi.mock("~/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: ({ children }: { readonly children?: ReactNode }) =>
		createElement("span", null, children),
}));

// Routed help has its own real-Router lifecycle proof; this fixture owns the authoring draft.
vi.mock("~/authoring-shell/ui/StudioPageHelp", () => ({
	StudioPageHelp: () => null,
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

vi.mock("~/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: (session: typeof state.unsavedSession) => {
		state.unsavedSession = session;
	},
}));
vi.mock("~/authoring-session/ui/useStudioUnsavedChangesOwner", () => ({
	useStudioUnsavedChangesOwner: () => ({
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
		location: {
			state: {
				__TSR_key: "item-form",
			},
		},
	},
	matchRoutes: () => [
		{
			routeId: "/desktop/studio/$projectId/items/$itemUid/form",
			params: {
				projectId: state.project?.projectId,
				itemUid: "item:water",
			},
			search: {},
		},
	],
};

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project,
}));
vi.mock("~/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(state.project),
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

vi.mock("~/authoring-form/ui/StudioItemAutocompleteField", () => ({
	StudioItemAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));
vi.mock("~/authoring-form/ui/StudioItemReferenceControl", () => ({
	StudioItemReferenceControl: ({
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
	...timeConditions,
	ui: "production",
	trigger: "open",
	progress: "default",

	uid: "item:water",

	title: "Water",
	description: "Fresh water.",
	artwork: {
		scale: 0.8,
		materialUid: "material:water",
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	state.canonical = {
		config: prepareGameConfigFn({
			materials: [
				{
					uid: "material:water",
					title: "Water",
					artworkUid: "artwork:water",
					roughness: {
						factor: 0.65,
					},
					metallic: {
						factor: 0,
					},
					specular: {
						factor: 1,
					},
				},
			],
			atmospheres: [
				{
					lighting: {
						shadowCapacity: 1,
						frames: [],
					},
					uid: "atmosphere:default",
					title: "Default",
				},
			],
			cursors: {},
			meta: {
				id: "studio-test",
				title: "Studio test",
				defaultSpaceSize: {
					width: 2,
					height: 2,
				},
			},
			resources: {
				hero: "hero",
			},
			start: {
				time: 720,
				currentSpaceUid: "initial",
				initialSpaceUids: [
					"initial",
				],
			},
			items: {
				[item.uid]: item,
			},
			spaces: [
				{
					conditions: [],

					uid: "initial",
					title: "initial",
					width: 2,
					height: 2,
					atmosphereUid: "atmosphere:default",
					mask: [],
					board: [],
				},
			],
		}),
	};
	state.project = {
		projectId: "studio-test",
		revision: 1,
		title: "Studio test",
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
	const renderSection = async (
		section: ReactNode,
		sectionId: SectionId = "identity",
		interactionIndex?: number,
		conditionUid?: string,
	) => {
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
					interactionIndex={interactionIndex}
					conditionUid={conditionUid}
					enableCapability={enableCapability}
					lineUid={productionLine?.uid}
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
	it("can remove a Counter created from a Rule before selecting it for the new Item", async () => {
		state.persisted = undefined;
		state.project = {
			...projectFn(),
			config: {
				...projectFn().config,
				itemById: new Map(),
			},
		};
		let session: ReturnType<typeof useFormSession>;
		const Probe = () => {
			session = useFormSession();
			return <ConditionsSection />;
		};
		const { container } = await render(<Probe />, true);
		const clickFn = async (selector: string) => {
			const button = container.querySelector<HTMLButtonElement>(selector);
			if (button === null) throw new Error(`Missing button ${selector}.`);
			await act(async () => button.click());
		};
		await act(async () => {
			session.form.setFieldValue("conditions", [
				{
					uid: "condition:stock",
					title: "Stock",
					root: {
						type: "counter",
						counterUid: "",
						min: 1,
						minInclusive: true,
						maxInclusive: true,
						not: false,
					},
				},
			]);
			session.form.setFieldValue("interval", {
				intervalMs: 100,
				type: "sequence",
				available: "condition:stock",
				outcome: [
					{
						type: "remove",
					},
				],
			});
		});
		await clickFn('[data-ui="ConditionTree"] [data-action^="edit counter"]');
		await clickFn('[data-action="open counter selection"]');
		const countersPanel = '[data-ui="StudioCollectionPanel"][data-ui-title="Counters"]';
		await clickFn(`${countersPanel} [data-action="create collection entry"]`);
		expect(session!.form.state.values.counters).toHaveLength(1);
		expect(session!.form.state.values.conditions[0].root).toMatchObject({
			counterUid: "",
		});
		await clickFn(`${countersPanel} [data-action="remove collection entry"]`);
		expect(session!.form.state.values.counters).toEqual([]);
		expect(state.saveItem).not.toHaveBeenCalled();
	});

	it("binds a counterpart Counter to actual Self definitions and saves after its last use is removed", async () => {
		const owner = ItemSchema.parse({
			...item,
			counters: [
				{
					uid: "shared-charge",
					title: "Owner charge",
					initial: 1,
					min: 0,
				},
			],
			conditions: [
				{
					uid: "condition:charged",
					title: "Charged",
					root: {
						type: "counter",
						counterUid: "shared-charge",
						min: 1,
					},
				},
			],
			interactions: [
				{
					uid: "apply-charge",
					on: "apply",
					selector: {
						type: "item",
						itemUid: "item:target",
					},
					receiver: {
						type: "sequence",
						available: "condition:charged",
						outcome: [
							{
								type: "remove",
							},
						],
					},
				},
			],
		});
		const target = ItemSchema.parse({
			...item,
			uid: "item:target",
			title: "Target",
			groups: [
				"charged items",
			],
			counters: [
				{
					uid: "shared-charge",
					title: "Shared charge",
					initial: 1,
					min: 0,
				},
				{
					uid: "target-charge",
					title: "Target charge",
					initial: 1,
					min: 0,
				},
			],
		});
		setFixtureItem(owner);
		setFixtureItem(target);
		setFixtureItem({
			...target,
			uid: "item:peer",
			title: "Peer",
			counters: target.counters?.slice(0, 1),
		});
		state.persisted = owner;
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return (
				<InteractionsSection
					direction="apply"
					onSelectedIndexChangeFn={() => undefined}
				/>
			);
		};
		const { container, renderSection } = await render(<Probe />);
		await renderSection(<Probe />, "apply", 0);
		const clickFn = async (selector: string, text?: string) => {
			const button = Array.from(container.querySelectorAll<HTMLButtonElement>(selector)).find(
				(button) => text === undefined || button.textContent.includes(text),
			);
			if (button === undefined) throw new Error(`Missing counterpart control ${selector}.`);
			await act(async () => button.click());
		};
		await clickFn('[data-ui-title="Apply"] [data-action^="edit apply"]');
		await clickFn('[data-action="edit condition available"]', "View rules");
		await clickFn('[data-ui="ConditionTree"] [data-action^="edit counter"]');
		expect(container.querySelector('[data-ui="ConditionTree"]')?.textContent).toContain(
			"Shared charge",
		);
		await clickFn('[data-action="open counter selection"]');
		await clickFn('[data-ui-title="Counters"] [data-action="edit target charge"]');
		expect(session?.form.state.values.conditions[0].root).toMatchObject({
			counterUid: "target-charge",
		});
		expect(container.querySelector('[data-ui="ConditionTree"]')?.textContent).toContain(
			"Target charge",
		);
		await act(async () =>
			session?.form.setFieldValue("interactions", (rules) =>
				rules?.map((rule) => ({
					...rule,
					selector: {
						type: "group",
						group: "charged items",
					},
				})),
			),
		);
		const sharedPicker = container.querySelector<HTMLInputElement>(
			'[data-ui="CounterRuleFields"] input[placeholder="Choose a Counter"]',
		);
		if (sharedPicker === null) throw new Error("Missing shared Counter picker.");
		await act(async () => sharedPicker.focus());
		const sharedOption = document.body.querySelector<HTMLButtonElement>(
			'[data-action="select shared charge"]',
		);
		if (sharedOption === null) throw new Error("Missing shared Counter option.");
		expect(document.body.querySelector('[data-action="select target charge"]')).toBeNull();
		await act(async () => sharedOption.click());
		expect(session?.form.state.values.conditions[0].root).toMatchObject({
			counterUid: "shared-charge",
		});
		await act(async () => {
			// Use a UID absent from the owner to exercise the dormant reference at Save.
			session?.form.setFieldValue("conditions[0].root", {
				type: "counter",
				counterUid: "target-charge",
				min: 1,
				minInclusive: true,
				maxInclusive: true,
				not: false,
			});
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).not.toHaveBeenCalled();
		await act(async () => {
			session?.form.setFieldValue("interactions", undefined);
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.saveItem.mock.lastCall?.[0].item.conditions[0].root).toMatchObject({
			counterUid: "target-charge",
		});
	});

	it("preserves interaction identity through Discard and hidden directions and participant Lines through Save", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const selectIndexFn = vi.fn();
		const Probe = ({ direction }: { readonly direction: "apply" | "receive" }) => {
			session = useFormSession();
			return (
				<InteractionsSection
					direction={direction}
					onSelectedIndexChangeFn={selectIndexFn}
				/>
			);
		};
		const configured = ItemSchema.parse({
			...item,

			interactions: [
				{
					uid: "apply-first",
					available: "condition:daytime",
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: [],
					receiver: [
						{
							uid: "shared-line",
							title: "Shared",
							input: [],
							weight: 5,
							available: "condition:daytime",
						},
					],
				},
				{
					uid: "receive",
					on: "receive",
					selector: {
						type: "any",
					},
					receiver: [
						{
							uid: "shared-line:embedded:2",
							title: "Shared",
							input: [],
							weight: 3,
						},
					],
				},
				{
					uid: "apply-last",
					available: "condition:daytime",
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: [],
				},
				{
					uid: "apply-selected",
					on: "apply",
					selector: {
						type: "any",
					},
				},
			],
		});
		state.persisted = configured;
		setFixtureItem(configured);
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		const { container, renderSection } = await render(<Probe direction="apply" />);
		const clickFn = async (selector: string) => {
			const button = container.querySelector<HTMLButtonElement>(selector);
			if (button === null) throw new Error(`Missing interaction control: ${selector}`);
			await act(async () => button.click());
		};
		const outer = '[data-ui="StudioCollectionPanel"][data-ui-title="Apply"]';
		const rowFn = (index: number) =>
			`${outer} [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="${index}"]`;
		const apply = <Probe direction="apply" />;
		await renderSection(apply, "apply");
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionMoveDown"]`);
		expect(session?.form.state.values.interactions).toEqual([
			configured.interactions![2],
			configured.interactions![1],
			configured.interactions![0],
			configured.interactions![3],
		]);
		expect(selectIndexFn).toHaveBeenLastCalledWith(2);
		await clickFn('[data-action="discard changes"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await renderSection(apply, "apply", 0);
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionRemove"]`);
		await renderSection(apply, "apply", 2);
		expect(session?.form.state.values.interactions?.[2].uid).toBe("apply-selected");
		await clickFn('[data-action="discard changes"]');
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					sectionId: "apply",
				}),
				search: expect.objectContaining({
					interaction: 3,
				}),
			}),
		);
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await clickFn(`${outer} [data-ui="StudioCollectionAdd"]`);
		await renderSection(apply, "apply", 4);
		await clickFn('[data-action="discard changes"]');
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				search: expect.objectContaining({
					interaction: undefined,
				}),
			}),
		);
		await renderSection(apply, "apply", 0);
		await clickFn(`${rowFn(0)} [data-action^="edit "]`);
		const clearEmpty = '[data-action="clear empty dragged action"]';
		await clickFn(clearEmpty);
		const { dragged: _emptyDragged, ...unconfiguredFirst } = configured.interactions![0];
		expect(session?.form.state.values.interactions?.[0]).toEqual(unconfiguredFirst);
		expect(container.querySelector(clearEmpty)).toBeNull();
		await clickFn('[data-action="discard changes"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await clickFn(clearEmpty);
		const draggedAction = '[data-action="open dragged action"]';
		await clickFn(draggedAction);
		await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="lines"]');
		expect(container.querySelector(draggedAction)?.textContent).toContain("Not configured");
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		const draggedList = '[data-ui="StudioCollectionPanel"][data-ui-title="Lines"]';
		await clickFn(`${draggedList} [data-action="create collection entry"]`);
		const title = container.querySelector<HTMLInputElement>(
			'input[name="interaction.line.title"]',
		);
		if (title === null) throw new Error("Missing embedded Line editor");
		await changeInput(title, "Dragged recipe");
		expect(container.querySelector(draggedAction)?.textContent).toContain("1 Line");
		expect(session?.form.state.values.interactions?.[0].dragged).toEqual([
			expect.objectContaining({
				uid: expect.any(String),
				title: "Dragged recipe",
				input: [],
				weight: 1,
			}),
		]);
		expect(session?.form.state.values.interactions?.slice(1)).toEqual(
			configured.interactions?.slice(1),
		);
		await clickFn('[data-action="open line inputs"]');
		await clickFn('[data-ui-title="Inputs"] [data-action="create collection entry"]');
		await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="materials"]');
		expect(
			readInteractionLinesFn(session?.form.state.values.interactions?.[0].dragged)[0]?.input,
		).toHaveLength(1);
		await clickFn('[data-action="clear line inputs"]');
		expect(
			readInteractionLinesFn(session?.form.state.values.interactions?.[0].dragged)[0]?.input,
		).toEqual([]);
		await clickFn(`${draggedList} [data-ui="StudioCollectionRemove"]`);
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		expect(session?.form.state.values.interactions?.[0].receiver).toEqual(
			configured.interactions?.[0].receiver,
		);
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionRemove"]`);
		expect(session?.form.state.values.interactions).toEqual(configured.interactions?.slice(1));
		expect(selectIndexFn).toHaveBeenLastCalledWith(1);
		await renderSection(<Probe direction="receive" />, "receive");
		await clickFn('[data-action="disable receive"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions?.slice(2));
		await renderSection(apply, "apply", 0);
		await clickFn(clearEmpty);
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionMoveDown"]`);
		const { dragged: _, ...clearedInteraction } = configured.interactions![2];
		const savedInteractions = [
			configured.interactions![3],
			clearedInteraction,
		];
		expect(session?.form.state.values.interactions).toEqual(savedInteractions);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.saveItem.mock.lastCall?.[0].item.interactions).toEqual(savedInteractions);
		expect(state.saveItem.mock.lastCall?.[0].item.interval).toEqual(configured.interval);
	});

	it("freezes nested input creation during Save and commits one choice after a failed save", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return <TimerSection kind="interval" />;
		};
		const configured = ItemSchema.parse({
			...item,
			interval: {
				intervalMs: 100,
				lines: [
					{
						uid: "line",
						title: "Existing",
						input: [],
						weight: 1,
					},
				],
			},
		});
		state.persisted = configured;
		setFixtureItem(configured);
		const { container, renderSection } = await render(<Probe />);
		await renderSection(<Probe />, "interval");
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-action="open interval action"]')!
				.click(),
		);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-action="edit existing"]',
				)!
				.click(),
		);
		const title = container.querySelector<HTMLInputElement>('input[name="line.title"]')!;
		await changeInput(title, "Changed before save");
		const open = container.querySelector<HTMLButtonElement>(
			'[data-action="open line inputs"]',
		)!;
		await act(async () => open.click());
		const panel = container.querySelector(
			'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"]',
		)!;
		expect(panel).not.toBeNull();
		const add = container.querySelector<HTMLButtonElement>(
			'[data-action="create collection entry"]',
		)!;
		await act(async () => add.click());
		const option = document.querySelector<HTMLButtonElement>(
			'[data-ui="StudioAddChoiceOption"][data-ui-id="materials"]',
		)!;
		expect(option).not.toBeNull();
		expect(container.querySelector("fieldset")?.contains(option)).toBe(true);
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
		const back = panel.querySelector<HTMLButtonElement>('[data-action="return to line"]')!;
		await act(async () => back.click());
		expect(panel.isConnected).toBe(true);
		expect(container.querySelector('input[name="line.title"]')).toBe(title);
		const entryPanel = container.querySelector(
			'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
		);
		await act(async () => {
			option.click();
			option.click();
		});
		expect(
			container.querySelector(
				'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
			),
		).toBe(entryPanel);
		expect(option.isConnected).toBe(true);
		expect(readTimerLinesFn(session!.form.state.values, "interval")?.[0]?.input).toEqual([]);
		expect(state.saveItem.mock.lastCall![0].item.interval.lines[0].input).toEqual([]);
		await act(async () => {
			rejectSave(new Error("Save failed"));
			await pending.catch(() => undefined);
		});
		expect(container.querySelector("fieldset")?.disabled).toBe(false);
		await act(async () => {
			option.click();
			option.click();
		});
		expect(
			container.querySelector(
				'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
			),
		).toBe(entryPanel);
		expect(option.closest("fieldset")?.disabled).toBe(true);
		await act(async () => option.click());
		expect(readTimerLinesFn(session!.form.state.values, "interval")?.[0]?.input).toEqual([
			expect.objectContaining({
				type: "materials",
			}),
		]);
		expect(panel.querySelectorAll('[data-ui="StudioCollectionPanelOption"]')).toHaveLength(1);
		await act(async () => {
			session!.form.setFieldValue(
				"interval.lines[0].input[0].query.selector.itemUid",
				item.uid,
			);
		});
		const cachedInputCreate = panel.querySelector<HTMLButtonElement>(
			'[data-ui="StudioCollectionAdd"]',
		)!;
		const openOutcomes = container.querySelector<HTMLButtonElement>(
			'[data-action="open line outcomes"]',
		)!;
		await act(async () => {
			openOutcomes.click();
			cachedInputCreate.click();
		});
		const outcomesPanel = container.querySelector(
			'[data-ui="StudioFormDetailPanel"][data-ui-title="Outcomes"]',
		)!;
		expect(outcomesPanel.querySelector("fieldset")?.disabled).toBe(false);
		expect(panel.querySelector("fieldset")?.disabled).toBe(true);
		expect(readTimerLinesFn(session!.form.state.values, "interval")?.[0]?.input).toHaveLength(
			1,
		);
		await act(async () => open.click());
		await act(async () =>
			panel
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanelOption"][data-ui-present="true"] button[data-action^="edit "]',
				)!
				.click(),
		);
		const rootCrumb = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"] [data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-action="return to lines"]',
		)!;
		await act(async () => rootCrumb.click());
		expect(readTimerLinesFn(session!.form.state.values, "interval")?.[0]?.title).toBe(
			"Changed before save",
		);
		expect(readTimerLinesFn(session!.form.state.values, "interval")?.[0]?.input).toHaveLength(
			1,
		);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-action="edit changed before save"]',
				)!
				.click(),
		);
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledTimes(2);
		expect(state.saveItem.mock.lastCall![0].item.interval.lines[0].input).toHaveLength(1);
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
			container.querySelector('[data-ui="StudioItemDeletedNotice"]')?.textContent,
		).toContain("deleted");
		expect(container.querySelector('[data-ui="StudioItemNotFound"]')).toBeNull();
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
				to: "./items/$itemUid/detail/$sectionId",
			}),
		);
		expect(container.querySelector('[data-ui="StudioItemNotFound"]')).not.toBeNull();
		expect(state.saveItem).not.toHaveBeenCalled();
	});
});

it("keeps duplicated identities and unsaved local references together through Save", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = ({
		section = "interval",
	}: {
		readonly section?: "interval" | "production" | "conditions" | "reactions";
	}) => {
		session = useFormSession();
		if (section === "conditions") return <ConditionsSection />;
		if (section === "reactions") return <ReactionsSection />;
		return section === "production" ? <ProductionSection /> : <TimerSection kind="interval" />;
	};
	const configured = ItemSchema.parse({
		...item,
		interval: {
			intervalMs: 100,
			lines: [
				{
					uid: "line:original",
					title: "Original",
					input: [],
					weight: 1,
				},
			],
		},
		production: {
			maxQueueSize: 1,
			defaultLineUid: "production:original",
			lines: [
				{
					uid: "production:original",
					available: "condition:daytime",
					title: "Original",
					input: [],
					runtimeMs: 1_000,
				},
			],
		},
	});
	state.persisted = configured;
	setFixtureItem(configured);
	state.saveItem.mockImplementation(async ({ item: saved }) => {
		state.persisted = saved;
		setFixtureItem(saved);
		return saved;
	});
	const { container, renderSection } = await render(<Probe />);
	await renderSection(<Probe />, "interval");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open interval action"]')!.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-action="edit original"]',
			)!
			.click(),
	);
	const openInputs = container.querySelector<HTMLButtonElement>(
		'[data-action="open line inputs"]',
	)!;
	await act(async () => openInputs.click());
	const retiredPanel = container.querySelector(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"]',
	)!;
	expect(retiredPanel).not.toBeNull();
	await act(async () =>
		retiredPanel
			.querySelector<HTMLButtonElement>('[data-action="create collection entry"]')!
			.click(),
	);
	const retiredChoice = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioAddChoiceOption"][data-ui-id="materials"]',
	)!;
	const duplicate = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-ui="StudioCollectionDuplicate"]',
	);
	if (duplicate === null) throw new Error("Missing duplicate Line control.");
	await act(async () => {
		duplicate.click();
		retiredChoice.click();
	});
	expect(retiredPanel.isConnected && !retiredPanel.querySelector("fieldset")?.disabled).toBe(
		false,
	);
	expect(
		container.querySelector(
			'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"] fieldset[data-ui-present="true"]',
		),
	).toBeNull();
	const duplicateUid = readTimerLinesFn(session?.form.state.values ?? {}, "interval")?.[1].uid;
	expect(duplicateUid).toBeTruthy();
	expect(duplicateUid).not.toBe("line:original");
	expect(
		readTimerLinesFn(session?.form.state.values ?? {}, "interval")?.map((line) => line.input),
	).toEqual([
		[],
		[],
	]);
	// Removing the selected parent must retire its old child before another cached choice fires.
	const tempCopy = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="1"] [data-ui="StudioCollectionDuplicate"]',
	)!;
	await act(async () => tempCopy.click());
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-action="open line inputs"]',
			)!
			.click(),
	);
	const tempList = container.querySelector(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"] fieldset[data-ui-present="true"]',
	)!;
	await act(async () =>
		tempList
			.querySelector<HTMLButtonElement>('[data-action="create collection entry"]')!
			.click(),
	);
	const tempChoice = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-ui="StudioAddChoiceOption"][data-ui-id="materials"]',
	)!;
	const removeTemp = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="2"] [data-ui="StudioCollectionRemove"]',
	)!;
	await act(async () => {
		removeTemp.click();
		tempChoice.click();
	});
	expect(
		readTimerLinesFn(session?.form.state.values ?? {}, "interval")?.map((line) => line.uid),
	).toEqual([
		"line:original",
		duplicateUid,
	]);
	expect(
		readTimerLinesFn(session?.form.state.values ?? {}, "interval")?.map((line) => line.input),
	).toEqual([
		[],
		[],
	]);
	expect(
		container.querySelector(
			'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"] fieldset[data-ui-present="true"]',
		),
	).toBeNull();
	expect(container.querySelector('input[name="line.title"]')).not.toBeNull();
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-action="open line inputs"]',
			)!
			.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"] fieldset[data-ui-present="true"] [data-action="create collection entry"]',
			)!
			.click(),
	);
	const movingChoice = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-ui="StudioAddChoiceOption"][data-ui-id="materials"]',
	)!;
	const moveParent = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="1"] [data-ui="StudioCollectionMoveUp"]',
	)!;
	await act(async () => {
		moveParent.click();
		movingChoice.click();
	});
	expect(
		readTimerLinesFn(session?.form.state.values ?? {}, "interval")?.map((line) => line.uid),
	).toEqual([
		duplicateUid,
		"line:original",
	]);
	expect(
		readTimerLinesFn(session?.form.state.values ?? {}, "interval")?.map((line) => line.input),
	).toEqual([
		[],
		[],
	]);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="0"] [data-ui="StudioCollectionMoveDown"]',
			)!
			.click(),
	);

	expect(session?.form.state.values.production?.lines).toEqual(configured.production?.lines);
	await act(async () => session?.form.setFieldValue("interval.lines[1].title", "Draft action"));

	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="0"] [data-action^="edit "]',
			)!
			.click(),
	);
	const openAvailable = container.querySelector<HTMLButtonElement>(
		'[data-ui="ProductionFields"] [data-action="edit condition available"]',
	);
	if (openAvailable === null) throw new Error("Missing Production Available editor.");
	const rulesPanel =
		'[data-ui="StudioCollectionPanel"][data-ui-title="Rules"] > fieldset[data-ui-present="true"]';
	const chooseTimeRuleFn = async () => {
		const choice = container.querySelector<HTMLButtonElement>(
			`${rulesPanel} [data-action="choose time of day range"]`,
		);
		if (choice === null) throw new Error("Missing direct Rule creation.");
		await act(async () => choice.click());
	};
	await act(async () => openAvailable.click());
	expect(container.querySelector(`${rulesPanel} [data-ui="ConditionTree"]`)).not.toBeNull();
	expect(container.querySelector('[data-ui-title="Conditions"]')).toBeNull();
	expect(session?.form.state.values.conditions).toHaveLength(configured.conditions.length);
	expect(session?.form.state.values.production?.lines[0].available).toBe("condition:daytime");
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition available"]',
			)!
			.click(),
	);
	expect(session?.form.state.values.production?.lines[0].available).toBeUndefined();
	await act(async () => openAvailable.click());
	expect(session?.form.state.values.conditions).toHaveLength(configured.conditions.length);
	await chooseTimeRuleFn();
	const firstDraftUid = session?.form.state.values.production?.lines[0].available;
	expect(firstDraftUid).toBeTruthy();
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition available"]',
			)!
			.click(),
	);
	expect(session?.form.state.values.conditions.some(({ uid }) => uid === firstDraftUid)).toBe(
		false,
	);
	await act(async () => openAvailable.click());
	await chooseTimeRuleFn();
	const conditionUid = session?.form.state.values.production?.lines[0].available;
	if (session === undefined || conditionUid === undefined)
		throw new Error("Missing draft Condition.");
	expect(configured.conditions.some(({ uid }) => uid === conditionUid)).toBe(false);
	expect(session.form.state.values.conditions.at(-1)).toMatchObject({
		uid: conditionUid,
		root: {
			type: "time",
		},
	});
	expect(container.querySelector('[data-ui="RuleFields"]')).not.toBeNull();
	expect(state.saveItem).not.toHaveBeenCalled();
	await renderSection(<ItemCountersControl />, "identity");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open item counters"]')!.click(),
	);
	const addCounter = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Counters"] [data-action="create collection entry"]',
	);
	if (addCounter === null) throw new Error("Missing Add Counter.");
	await act(async () => addCounter.click());
	expect(
		container.querySelector('[data-ui="CounterFields"] [data-ui-invalid="true"]'),
	).toBeNull();
	const counterUid = session.form.state.values.counters[0]?.uid;
	if (counterUid === undefined) throw new Error("Missing draft Counter.");
	for (const [field, value] of [
		[
			"title",
			"Energy",
		],
		[
			"initial",
			"4.25",
		],
		[
			"min",
			"0",
		],
		[
			"max",
			"10",
		],
	]) {
		const input = container.querySelector<HTMLInputElement>(
			`input[name="counter-${counterUid}-${field}"]`,
		);
		if (input === null) throw new Error(`Missing Counter ${field} input.`);
		await changeInput(input, value);
	}
	expect((configured.counters ?? []).some(({ uid }) => uid === counterUid)).toBe(false);
	const counterConditionIndex = session.form.state.values.conditions.findIndex(
		({ uid }) => uid === conditionUid,
	);
	const counterConditionPath = `conditions[${counterConditionIndex}].root` as const;
	const previousRoot = session.form.state.values.conditions[counterConditionIndex].root;
	await act(async () =>
		session?.form.setFieldValue(counterConditionPath, {
			type: "counter",
			counterUid: "",
			min: 1,
			minInclusive: true,
			maxInclusive: true,
			not: false,
		}),
	);
	await renderSection(<Probe section="conditions" />, "conditions", undefined, conditionUid);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ConditionTree"] [data-action^="edit counter"]',
			)!
			.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>('[data-action="open counter selection"]')!
			.click(),
	);
	const counterOption = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Counters"] [data-action="edit energy"]',
	);
	// biome-ignore lint/plugin/review-if-heavy-block: Each lookup asserts that a different control exists at its own stage of the draft interaction.
	if (counterOption === null) throw new Error("Missing unsaved Counter option.");
	await act(async () => counterOption.click());
	expect(session.form.state.values.conditions[counterConditionIndex].root).toMatchObject({
		type: "counter",
		counterUid,
	});
	expect(state.saveItem).not.toHaveBeenCalled();

	const counterEditor = container.querySelector<HTMLInputElement>(
		`[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] input[name="counter-${counterUid}-title"]`,
	);
	expect(counterEditor?.value).toBe("Energy");
	const [energy] = session.form.state.values.counters;
	await act(async () =>
		session?.form.setFieldValue("counters", [
			{
				...energy,
				uid: "other",
				title: "Other",
			},
			energy,
		]),
	);
	expect(
		container.querySelector(
			`[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] input[name="counter-${counterUid}-title"]`,
		),
	).toBe(counterEditor);
	await act(async () =>
		session?.form.setFieldValue("counters", [
			energy,
		]),
	);

	await renderSection(<ItemCountersControl />, "identity");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open item counters"]')!.click(),
	);
	const trash = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Counters"] [data-ui="StudioCollectionRemove"]',
	);
	if (trash === null) throw new Error("Missing Counter trash.");
	expect(trash.disabled).toBe(true);
	await act(async () => trash.click());
	expect(session.form.state.values.counters[0]?.uid).toBe(counterUid);
	const counterRule = session.form.state.values.conditions[counterConditionIndex].root;
	await act(async () => session?.form.setFieldValue(counterConditionPath, previousRoot));
	expect(trash.disabled).toBe(false);
	await act(async () => session?.form.setFieldValue(counterConditionPath, counterRule));
	expect(trash.disabled).toBe(true);

	await renderSection(<Probe section="reactions" />, "reactions");
	const addReaction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Reactions"] [data-action="create collection entry"]',
	);
	if (addReaction === null) throw new Error("Missing Create reaction action.");
	await act(async () => addReaction.click());
	const reactionUid = session.form.state.values.reactions[0]?.uid;
	if (reactionUid === undefined) throw new Error("Missing draft Reaction.");
	expect(
		container.querySelector('[data-ui="ReactionFields"] [data-ui-invalid="true"]'),
	).toBeNull();
	const reactionName = container.querySelector<HTMLInputElement>(
		`input[name="reaction-${reactionUid}-title"]`,
	);
	if (reactionName === null) throw new Error("Missing Reaction name.");
	await changeInput(reactionName, "Respond to permission");
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ReactionFields"] [data-action="edit condition condition"]',
			)!
			.click(),
	);
	await chooseTimeRuleFn();
	const reactionConditionUid = session.form.state.values.reactions[0].conditionUid;
	expect(reactionConditionUid).not.toBe(conditionUid);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ReactionFields"] [data-action="open reaction action"]',
			)!
			.click(),
	);
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="choose lines"]')!.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Lines"] [data-action="create collection entry"]',
			)!
			.click(),
	);
	const reactionLineTitle = container.querySelector<HTMLInputElement>(
		'input[name="line.title"]',
	)!;
	await changeInput(reactionLineTitle, "Draft action");
	const reactionLine = requireReactionLinesFn(session.form.state.values.reactions[0])[0];
	expect(reactionLine.uid).not.toBe(duplicateUid);
	const weight = container.querySelector<HTMLInputElement>(
		'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Line"] input[type="number"]',
	);
	if (weight === null) throw new Error("Missing Reaction candidate weight.");
	await changeInput(weight, "4");
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Line"] [data-action="edit condition available"]',
			)!
			.click(),
	);
	await chooseTimeRuleFn();
	const reactionLineConditionUid = requireReactionLinesFn(
		session.form.state.values.reactions[0],
	)[0].available;
	expect(reactionLineConditionUid).not.toBe(reactionConditionUid);
	expect(session.form.state.values.reactions).toEqual([
		{
			uid: reactionUid,
			title: "Respond to permission",
			conditionUid: reactionConditionUid,
			lines: [
				{
					...reactionLine,
					weight: 4,
					available: reactionLineConditionUid,
				},
			],
		},
	]);
	expect(state.saveItem).not.toHaveBeenCalled();

	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	const duplicateProduction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionDuplicate"]',
	);
	if (duplicateProduction === null) throw new Error("Missing duplicate Production control.");
	await act(async () => duplicateProduction.click());
	const productionUid = session?.form.state.values.production?.lines[1].uid;
	expect(productionUid).toBeTruthy();
	expect(productionUid).not.toBe("production:original");
	expect(productionUid).not.toBe(duplicateUid);
	expect(session?.form.state.values.production?.lines[1]).toMatchObject({
		title: "Original",
	});
	expect(session?.form.state.values.production?.defaultLineUid).toBe("production:original");
	const recipeTitle = container.querySelector<HTMLInputElement>('input[name="production.title"]');
	if (recipeTitle === null) throw new Error("Missing Production Line editor.");
	await changeInput(recipeTitle, "Copied recipe");
	const durationInput = container.querySelector<HTMLInputElement>(
		'[data-ui="ProductionFields"] [data-ui="StudioDurationControlInput"]',
	)!;
	expect(durationInput.value).toBe("00:01");
	await changeInput(durationInput, "2.5");
	expect(session?.form.state.values.production?.lines[0].runtimeMs).toBe(1000);
	expect(session?.form.state.values.production?.lines[1].runtimeMs).toBe(2500);
	expect(session?.form.state.values.production?.lines[0].title).toBe("Original");
	const setDefault = container.querySelector<HTMLButtonElement>(
		'button[data-action="choose default"]',
	);
	if (setDefault === null) throw new Error("Missing Production Default control.");
	await act(async () => setDefault.click());
	const defaultYes = document.querySelector<HTMLButtonElement>(
		'[data-action="select default yes"]',
	);
	if (defaultYes === null) throw new Error("Missing Default Yes option.");
	await act(async () => defaultYes.click());
	expect(session?.form.state.values.production?.defaultLineUid).toBe(productionUid);
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
	const saved = state.saveItem.mock.lastCall?.[0].item;
	expect(saved.interval.lines[1].uid).toBe(duplicateUid);
	expect(saved.production.lines[0].available).toBe(conditionUid);
	expect(
		saved.conditions.find(({ uid }: { readonly uid: string }) => uid === conditionUid)?.title,
	).toBe("Time of day range");
	expect(saved.production.lines[1]).toMatchObject({
		uid: productionUid,
		available: conditionUid,
		title: "Copied recipe",
		runtimeMs: 2500,
	});
	expect(saved.production.defaultLineUid).toBe(productionUid);
	expect(saved.counters).toEqual([
		expect.objectContaining({
			uid: counterUid,
			title: "Energy",
			initial: 4.25,
			min: 0,
			max: 10,
		}),
	]);
	expect(saved.conditions[counterConditionIndex].root).toMatchObject({
		type: "counter",
		counterUid,
	});
	expect(saved.reactions).toEqual([
		{
			uid: reactionUid,
			title: "Respond to permission",
			conditionUid: reactionConditionUid,
			lines: [
				{
					...reactionLine,
					description: undefined,
					weight: 4,
					available: reactionLineConditionUid,
				},
			],
		},
	]);

	await renderSection(<Probe section="production" />, "production");
	expect(session?.form.state.values.production?.defaultLineUid).toBe(productionUid);
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	const removeProduction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionPanelOption"][data-ui-index="1"] [data-ui="StudioCollectionRemove"]',
	);
	if (removeProduction === null) throw new Error("Missing remove Production control.");
	await act(async () => removeProduction.click());
	expect(session?.form.state.values.production?.lines.map(({ uid }) => uid)).toEqual([
		"production:original",
	]);
	expect(session?.form.state.values.production?.defaultLineUid).toBeUndefined();
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
	expect(state.saveItem.mock.lastCall?.[0].item.production.defaultLineUid).toBeUndefined();
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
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

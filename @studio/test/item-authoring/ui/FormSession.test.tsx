import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
const U = {
	water: 101,
	target: 102,
	peer: 103,
	material: 501,
	artwork: 402,
	atmosphere: 301,
	hero: 401,
	initial: 201,
	charged: 601,
	sharedCharge: 701,
	targetCharge: 702,
	stock: 1101,
	chargedCondition: 1102,
	daytime: 1001,
	daytimeRoot: 1002,
	nighttime: 1003,
	nighttimeRoot: 1004,
	interval: 1201,
	applyCharge: 1301,
	applyFirst: 1302,
	receive: 1303,
	applyLast: 1304,
	applySelected: 1305,
	production: 1401,
	otherProduction: 1402,
	originalProduction: 1403,
	grow: 1404,
	growth: 1202,
} as const;
import { TimerActionControl } from "~studio/production-authoring/ui/TimerActionControl";
import { timeConditions } from "~test/condition/support/timeConditions";
// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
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
import { Form } from "~studio/item-authoring/ui/Form";
import { ConditionsSection } from "~studio/item-authoring/ui/ConditionsSection";
import { ItemCountersControl } from "~studio/item-authoring/ui/ItemCountersControl";

import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { IdentitySection } from "~studio/item-authoring/ui/IdentitySection";

import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";
import { TimerSection } from "~studio/item-authoring/ui/TimerSection";
import { InteractionsSection } from "~studio/item-authoring/ui/InteractionsSection";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

// Local draft/section wiring borrows open Shell admission; the actual-Shell suite owns command exclusion.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("~studio/project-authoring/fx/readProjectFx", () => ({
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
		useLocation: () => "/studio/studio-test/items/item/detail/identity",
		useMatches: () => "/studio/studio-test/items/item/detail/identity",
		useNavigate: () => state.navigate,
		useRouter: () => sectionRouter,
		useRouterState: ({
			select,
		}: {
			readonly select: (router: typeof sectionRouter.state) => unknown;
		}) => select(sectionRouter.state),
	};
});

vi.mock("~studio/ui/ui/LinkButton", async (importOriginal) => ({
	...(await importOriginal<typeof import("~studio/ui/ui/LinkButton")>()),
}));
vi.mock("~studio/ui/ui/LinkButtonLink", async (importOriginal) => ({
	...(await importOriginal<typeof import("~studio/ui/ui/LinkButtonLink")>()),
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

vi.mock("~studio/ui/ui/Button", () => ({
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
vi.mock("~studio/ui/ui/PrimaryButton", () => ({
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

vi.mock("~studio/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: ({ children }: { readonly children?: ReactNode }) =>
		createElement("span", null, children),
}));

// Routed help has its own real-Router lifecycle proof; this fixture owns the authoring draft.
vi.mock("~studio/authoring-shell/ui/StudioPageHelp", () => ({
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

vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: (session: typeof state.unsavedSession) => {
		state.unsavedSession = session;
	},
}));
vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesOwner", () => ({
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
			routeId: "/_app/studio/$projectId/items/$itemUid/form",
			fullPath: "/studio/$projectId/items/$itemUid/form",
			params: {
				projectId: state.project?.projectId,
				itemUid: U.water,
			},
			search: {},
		},
	],
};

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project,
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(state.project),
}));

vi.mock("~studio/item-authoring/ui/useItemByUid", () => ({
	useItemByUid: () => state.persisted,
}));

vi.mock("~studio/tile-rendering/ui/ArtworkPreview", () => ({
	ArtworkPreview: () => null,
}));

vi.mock("~studio/authoring-form/ui/ResourceReferenceControl", () => ({
	ResourceReferenceControl: ({
		label,
		value,
		onChangeFn,
	}: {
		readonly label: string;
		readonly value: number;
		readonly onChangeFn: (value: number) => void;
	}) =>
		createElement("input", {
			"data-resource-label": label,
			value,
			onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
				onChangeFn(event.target.value === "" ? 0 : IdKeySchema.parse(event.target.value)),
		}),
}));
vi.mock("~studio/authoring-form/ui/ResourceAutocompleteField", () => ({
	ResourceAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));

vi.mock("~studio/authoring-form/ui/StudioItemAutocompleteField", () => ({
	StudioItemAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));
vi.mock("~studio/authoring-form/ui/StudioItemReferenceControl", () => ({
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
		groups: [
			{
				uid: U.charged,
				title: "charged items",
			},
		],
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
	...timeConditions({
		daytime: U.daytime,
		daytimeRuleSet: U.daytimeRoot,
		nighttime: U.nighttime,
		nighttimeRuleSet: U.nighttimeRoot,
	}),
	ui: "production",
	trigger: "open",

	uid: U.water,
	title: "Water",
	description: "Fresh water.",
	artwork: {
		scale: 0.8,
		materialUid: U.material,
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	state.canonical = {
		config: prepareGameConfigFn({
			groups: [
				{
					uid: U.charged,
					title: "charged items",
				},
			],
			counters: [
				{
					uid: U.sharedCharge,
					title: "Owner charge",
				},
				{
					uid: U.targetCharge,
					title: "Target charge",
				},
			],
			materials: [
				{
					uid: U.material,
					title: "Water",
					artworkUid: U.artwork,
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
						phases: [],
					},
					uid: U.atmosphere,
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
				hero: U.hero,
			},
			start: {
				time: 720,
				currentSpaceUid: U.initial,
				initialSpaceUids: [
					U.initial,
				],
			},
			items: {
				[item.uid]: item,
			},
			spaces: [
				{
					uid: U.initial,
					title: "initial",
					width: 2,
					height: 2,
					atmosphereUid: U.atmosphere,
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
	productionUid?: number,
) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const renderSection = async (
		section: ReactNode,
		sectionId: SectionId = "identity",
		interactionIndex?: number,
		conditionUid?: number,
	) => {
		await act(async () => {
			root.render(
				<StudioEntryProvider value="/studio/$projectId">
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
						productionUid={productionUid}
						uid={item.uid}
					>
						{section}
					</Form>
				</StudioEntryProvider>,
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

const selectCounterFn = async (container: HTMLElement, counterTitle: string, scope = "") => {
	const input = container.querySelector<HTMLInputElement>(
		`${scope} input[data-ui="StudioSearchComboboxInput"][placeholder="Choose a Counter"]`,
	);
	if (input === null) throw new Error("Missing catalogue Counter picker.");
	await act(async () => input.click());
	const option = document.querySelector<HTMLButtonElement>(
		`[data-ui="StudioSearchComboboxMenu"] [data-action="select ${counterTitle.toLowerCase()}"]`,
	);
	if (option === null) throw new Error(`Missing catalogue Counter ${counterTitle}.`);
	await act(async () => option.click());
};

describe("item section form session", () => {
	it("can remove initial equipment while keeping catalogue Counters available to a new Item Rule", async () => {
		state.persisted = undefined;
		state.project = {
			...projectFn(),
			config: {
				...projectFn().config,
				itemById: new Map(),
				groups: [
					{
						uid: U.charged,
						title: "charged items",
					},
				],
			},
		};
		let session: ReturnType<typeof useFormSession>;
		const Probe = () => {
			session = useFormSession();
			return <ItemCountersControl />;
		};
		const { container, renderSection } = await render(<Probe />, true);
		const clickFn = async (selector: string) => {
			const button = container.querySelector<HTMLButtonElement>(selector);
			if (button === null) throw new Error(`Missing button ${selector}.`);
			await act(async () => button.click());
		};
		await act(async () => {
			session.form.setFieldValue("conditions", [
				{
					uid: U.stock,
					title: "Stock",
					root: {
						type: "counter",
						counterUid: 0,
						min: 1,
						minInclusive: true,
						maxInclusive: true,
						not: false,
					},
				},
			]);
			session.form.setFieldValue("interval", [
				{
					uid: U.interval,
					intervalMs: 100,
					type: "sequence",
					available: U.stock,
					outcome: [
						{
							type: "remove",
						},
					],
				},
			]);
		});

		await clickFn('[data-action="open item initial counters"]');
		const countersPanel = '[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"]';
		await clickFn(`${countersPanel} [data-action="create collection entry"]`);
		await clickFn('[data-action="choose owner charge"]');
		expect(session!.form.state.values.counters).toHaveLength(1);
		expect(session!.form.state.values.conditions[0].root).toMatchObject({
			counterUid: 0,
		});
		await clickFn(`${countersPanel} [data-action="remove collection entry"]`);
		expect(session!.form.state.values.counters).toEqual([]);
		await renderSection(<ConditionsSection />, "conditions");
		await clickFn('[data-ui="ConditionTree"] [data-action^="edit counter"]');
		await selectCounterFn(container, "Owner charge", '[data-ui="CounterRuleFields"]');
		expect(session!.form.state.values.conditions[0].root).toMatchObject({
			counterUid: U.sharedCharge,
		});
		expect(session!.form.state.values.counters).toEqual([]);
		expect(state.saveItem).not.toHaveBeenCalled();
	});

	it("binds catalogue Counters to a counterpart branch with Item and Group selectors", async () => {
		const owner = ItemSchema.parse({
			...item,
			counters: [
				{
					uid: U.sharedCharge,
					initial: 1,
					min: 0,
				},
			],
			conditions: [
				{
					uid: U.chargedCondition,
					title: "Charged",
					root: {
						type: "counter",
						counterUid: U.sharedCharge,
						min: 1,
					},
				},
			],
			interactions: [
				{
					uid: U.applyCharge,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					receiver: {
						type: "sequence",
						available: U.chargedCondition,
						outcome: [
							{
								type: "counter",
								counterUid: U.sharedCharge,
								delta: -1,
							},
						],
					},
				},
			],
		});
		const target = ItemSchema.parse({
			...item,
			uid: U.target,
			conditions: [],
			title: "Target",
			groups: [
				U.charged,
			],
			counters: [
				{
					uid: U.sharedCharge,
					initial: 1,
					min: 0,
				},
				{
					uid: U.targetCharge,
					initial: 1,
					min: 0,
				},
			],
		});
		setFixtureItem(owner);
		setFixtureItem(target);
		setFixtureItem({
			...target,
			uid: U.peer,
			title: "Peer",
			counters: target.counters?.slice(0, 1),
		});
		state.persisted = owner;
		state.saveItem.mockImplementation(async ({ item: saved }) => {
			state.persisted = saved;
			setFixtureItem(saved);
			return saved;
		});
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
			const button = Array.from(
				container.querySelectorAll<HTMLButtonElement>(selector),
			).findLast((button) => text === undefined || button.textContent.includes(text));
			if (button === undefined) throw new Error(`Missing counterpart control ${selector}.`);
			await act(async () => button.click());
		};
		await clickFn('[data-ui-title="Apply"] [data-action^="edit apply"]');
		await clickFn(
			'[data-ui="StudioInteractionBranch"][data-branch="receiver"] [data-action="open line outcomes"]',
		);
		await clickFn('[data-ui-title="Outcomes"] [data-action^="edit outcome"]');
		await selectCounterFn(container, "Target charge");
		expect(session?.form.state.values.interactions?.[0].receiver).toMatchObject({
			outcome: [
				{
					type: "counter",
					counterUid: U.targetCharge,
					delta: -1,
				},
			],
		});
		await clickFn('[data-action="edit condition available"]', "View rules");
		await clickFn('[data-ui="ConditionTree"] [data-action^="edit counter"]');
		expect(container.querySelector('[data-ui="ConditionTree"]')?.textContent).toContain(
			"Owner charge",
		);
		await selectCounterFn(container, "Target charge", '[data-ui="CounterRuleFields"]');
		expect(session?.form.state.values.conditions[0].root).toMatchObject({
			counterUid: U.targetCharge,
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
						groupUid: U.charged,
					},
					receiver: {
						type: "sequence",
						available: rule.receiver?.available,
						outcome: [
							{
								type: "counter",
								counterUid: U.sharedCharge,
								delta: -1,
							},
						],
					},
				})),
			),
		);
		await selectCounterFn(container, "Target charge", '[data-ui="CounterRuleFields"]');
		await act(async () => {
			// Use a UID absent from the owner to exercise the dormant reference at Save.
			session?.form.setFieldValue("conditions[0].root", {
				type: "counter",
				counterUid: U.targetCharge,
				min: 1,
				minInclusive: true,
				maxInclusive: true,
				not: false,
			});
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.saveItem.mock.lastCall?.[0].item.conditions[0].root).toMatchObject({
			counterUid: U.targetCharge,
		});
	});

	it("preserves interaction identity through Discard and hidden directions and direct Outcomes through Save", async () => {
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
					uid: U.applyFirst,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						available: U.daytime,
						outcome: [
							{
								type: "time",
								time: 720,
							},
						],
					},
					receiver: {
						type: "sequence",
						available: U.daytime,
						outcome: [
							{
								type: "time",
								time: 720,
							},
						],
					},
				},
				{
					uid: U.receive,
					on: "receive",
					selector: {
						type: "any",
					},
					receiver: {
						type: "sequence",
						outcome: [
							{
								type: "time",
								time: 720,
							},
						],
					},
				},
				{
					uid: U.applyLast,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						available: U.daytime,
						outcome: [
							{
								type: "time",
								time: 720,
							},
						],
					},
				},
				{
					uid: U.applySelected,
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
		expect(session?.form.state.values.interactions?.[2].uid).toBe(U.applySelected);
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
		const draggedBranch = '[data-ui="StudioInteractionBranch"][data-branch="dragged"]';
		const clear = `${draggedBranch} [data-action="clear line outcomes"]`;
		await clickFn(clear);
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		await clickFn('[data-action="discard changes"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await clickFn(clear);
		await clickFn(`${draggedBranch} [data-action="open line outcomes"]`);
		await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="sequence"]');
		const outcomes = '[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"]';
		await clickFn(`${outcomes} [data-action="create collection entry"]`);
		await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="time"]');
		expect(session?.form.state.values.interactions?.[0].dragged).toMatchObject({
			type: "sequence",
			outcome: [
				{
					type: "time",
				},
			],
		});
		expect(session?.form.state.values.interactions?.slice(1)).toEqual(
			configured.interactions?.slice(1),
		);
		await clickFn(clear);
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
		await clickFn(clear);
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

	it("selects the exact Production recipe and freezes nested material creation until a failed Save settles", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return <ProductionSection />;
		};
		const configured = ItemSchema.parse({
			...item,
			production: {
				lines: [
					{
						uid: U.otherProduction,
						title: "Other recipe",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 500,
					},
					{
						uid: U.production,
						title: "Original",
						input: [],
						outcome: {
							type: "roll",
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "time",
											time: 720,
										},
									],
								},
							],
						},
						runtimeMs: 100,
					},
				],
			},
		});
		state.persisted = configured;
		setFixtureItem(configured);
		const { container, renderSection } = await render(
			<Probe />,
			false,
			undefined,
			U.production,
		);
		await renderSection(<Probe />, "production");
		const title = container.querySelector<HTMLInputElement>('input[name="production.title"]')!;
		expect(title.value).toBe("Original");
		await changeInput(title, "Changed before save");
		expect(session!.form.state.values.production?.lines[0]).toEqual(
			configured.production?.lines[0],
		);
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
		const back = panel.querySelector<HTMLButtonElement>(
			'[data-action="return to production"]',
		)!;
		await act(async () => back.click());
		expect(panel.isConnected).toBe(true);
		expect(container.querySelector('input[name="production.title"]')).toBe(title);
		const entryPanel = container.querySelector(
			'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
		);
		await act(async () => {
			add.click();
			add.click();
		});
		expect(
			container.querySelector(
				'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
			),
		).toBe(entryPanel);
		expect(add.isConnected).toBe(true);
		expect(session!.form.state.values.production?.lines[1]?.input).toEqual([]);
		expect(state.saveItem.mock.lastCall![0].item.production.lines[1].input).toEqual([]);
		await act(async () => {
			rejectSave(new Error("Save failed"));
			await pending.catch(() => undefined);
		});
		expect(container.querySelector("fieldset")?.disabled).toBe(false);
		await act(async () => add.click());
		expect(session!.form.state.values.production?.lines[1]?.input).toEqual([
			expect.objectContaining({
				type: "materials",
			}),
		]);
		expect(panel.querySelectorAll('[data-ui="StudioCollectionPanelOption"]')).toHaveLength(1);
		await act(async () => {
			session!.form.setFieldValue(
				"production.lines[1].input[0].query.selector.itemUid",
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
		expect(session!.form.state.values.production?.lines[1]?.input).toHaveLength(1);
		await act(async () => open.click());
		await act(async () =>
			panel
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanelOption"][data-ui-present="true"] button[data-action^="edit "]',
				)!
				.click(),
		);
		const rootCrumb = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"] [data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-action="return to production"]',
		)!;
		await act(async () => rootCrumb.click());
		expect(session!.form.state.values.production?.lines[1]?.title).toBe("Changed before save");
		expect(session!.form.state.values.production?.lines[1]?.input).toHaveLength(1);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-action="edit changed before save"]',
				)!
				.click(),
		);
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-action="clear line outcomes"]')!
				.click(),
		);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledTimes(2);
		expect(state.saveItem.mock.lastCall![0].item.production.lines[1].input).toHaveLength(1);
		expect(state.saveItem.mock.lastCall![0].item.production.lines[1].outcome).toEqual({
			type: "sequence",
			outcome: [],
		});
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
				groups: [
					{
						uid: U.charged,
						title: "charged items",
					},
				],
			},
		};
		await renderSection(<IdentitySection />);

		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Unpublished water title",
		);
		expect(container.querySelector('[data-ui="StudioItemDeletedNotice"]')).not.toBeNull();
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
				from: "/studio/$projectId",
				to: "./items/$itemUid/detail/$sectionId",
			}),
		);
		expect(container.querySelector('[data-ui="StudioItemNotFound"]')).not.toBeNull();
		expect(state.saveItem).not.toHaveBeenCalled();
	});
});

it("keeps unsaved local references together through Save", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = ({
		section = "interval",
	}: {
		readonly section?: "interval" | "production" | "conditions";
	}) => {
		session = useFormSession();
		if (section === "conditions") return <ConditionsSection />;
		return section === "production" ? <ProductionSection /> : <TimerSection />;
	};
	const configured = ItemSchema.parse({
		...item,
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				type: "sequence",
				outcome: [],
			},
		],
		production: {
			lines: [
				{
					uid: U.originalProduction,
					runWhile: U.daytime,
					title: "Original",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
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
	const openRunWhile = container.querySelector<HTMLButtonElement>(
		'[data-ui="ProductionFields"] [data-action="edit condition run while"]',
	);
	if (openRunWhile === null) throw new Error("Missing Production Run while editor.");
	const rulesPanel =
		'[data-ui="StudioCollectionPanel"][data-ui-title="Rules"] > fieldset[data-ui-present="true"]';
	const chooseTimeRuleFn = async () => {
		const choice = container.querySelector<HTMLButtonElement>(
			`${rulesPanel} [data-action="choose time of day range"]`,
		);
		if (choice === null) throw new Error("Missing direct Rule creation.");
		await act(async () => choice.click());
	};
	await act(async () => openRunWhile.click());
	expect(container.querySelector(`${rulesPanel} [data-ui="ConditionTree"]`)).not.toBeNull();
	expect(container.querySelector('[data-ui-title="Conditions"]')).toBeNull();
	expect(session?.form.state.values.conditions).toHaveLength(configured.conditions.length);
	expect(session?.form.state.values.production?.lines[0].runWhile).toBe(U.daytime);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition run while"]',
			)!
			.click(),
	);
	expect(session?.form.state.values.production?.lines[0].runWhile).toBeUndefined();
	await act(async () => openRunWhile.click());
	expect(session?.form.state.values.conditions).toHaveLength(configured.conditions.length);
	await chooseTimeRuleFn();
	const firstDraftUid = session?.form.state.values.production?.lines[0].runWhile;
	expect(firstDraftUid).toBeTruthy();
	await act(async () =>
		session?.form.setFieldValue("production.lines[0].available", firstDraftUid),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition available"]',
			)!
			.click(),
	);
	expect(session?.form.state.values.production?.lines[0].available).toBeUndefined();
	expect(session?.form.state.values.conditions.some(({ uid }) => uid === firstDraftUid)).toBe(
		true,
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition run while"]',
			)!
			.click(),
	);
	expect(session?.form.state.values.conditions.some(({ uid }) => uid === firstDraftUid)).toBe(
		false,
	);
	await act(async () => openRunWhile.click());
	await chooseTimeRuleFn();
	const conditionUid = session?.form.state.values.production?.lines[0].runWhile;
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
		container
			.querySelector<HTMLButtonElement>('[data-action="open item initial counters"]')!
			.click(),
	);
	const addCounter = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"] [data-action="create collection entry"]',
	);
	if (addCounter === null) throw new Error("Missing Add Counter.");
	await act(async () => addCounter.click());
	const chooseCounter = container.querySelector<HTMLButtonElement>(
		'[data-action="choose owner charge"]',
	);
	if (chooseCounter === null) throw new Error("Missing catalogue initial Counter choice.");
	await act(async () => chooseCounter.click());
	expect(
		container.querySelector('[data-ui="CounterFields"] [data-ui-invalid="true"]'),
	).toBeNull();
	const counterUid = session.form.state.values.counters[0]?.uid;
	if (counterUid === undefined) throw new Error("Missing draft Counter.");
	for (const [field, value] of [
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
	await act(async () =>
		session?.form.setFieldValue(counterConditionPath, {
			type: "counter",
			counterUid: 0,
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
	await selectCounterFn(container, "Owner charge", '[data-ui="CounterRuleFields"]');
	expect(session.form.state.values.conditions[counterConditionIndex].root).toMatchObject({
		type: "counter",
		counterUid,
	});
	expect(state.saveItem).not.toHaveBeenCalled();

	await renderSection(<ItemCountersControl />, "identity");
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>('[data-action="open item initial counters"]')!
			.click(),
	);
	const initialPanel = '[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"]';
	const [initialCounter] = session.form.state.values.counters;
	expect(initialCounter).toMatchObject({
		uid: counterUid,
		initial: 4.25,
		min: 0,
		max: 10,
	});
	const trash = container.querySelector<HTMLButtonElement>(
		`${initialPanel} [data-ui="StudioCollectionRemove"]`,
	);
	// biome-ignore lint/plugin/review-if-heavy-block: These lookups independently validate controls at separate stages of the retained draft workflow.
	if (trash === null) throw new Error("Missing initial Counter trash.");
	expect(trash.disabled).toBe(false);
	await act(async () => trash.click());
	expect(session.form.state.values.counters).toEqual([]);
	expect(session.form.state.values.conditions[counterConditionIndex].root).toMatchObject({
		counterUid,
	});
	await act(async () =>
		session?.form.setFieldValue("counters", [
			initialCounter,
		]),
	);

	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	await act(async () => session?.form.setFieldValue("production.lines[0].available", U.daytime));
	const duplicateProduction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionDuplicate"]',
	);
	if (duplicateProduction === null) throw new Error("Missing duplicate Production control.");
	await act(async () => duplicateProduction.click());
	const productionUid = session?.form.state.values.production?.lines[1].uid;
	expect(productionUid).toBeTruthy();
	expect(productionUid).not.toBe(U.originalProduction);
	expect(session?.form.state.values.production?.lines[1]).toMatchObject({
		title: "Original",
	});
	const recipeTitle = container.querySelector<HTMLInputElement>('input[name="production.title"]');
	if (recipeTitle === null) throw new Error("Missing Production Line editor.");
	await changeInput(recipeTitle, "Copied recipe");
	const durationInput = container.querySelector<HTMLInputElement>(
		'[data-ui="ProductionFields"] [data-ui="StudioDurationControlInput"]',
	)!;
	await changeInput(durationInput, "2.5");
	expect(session?.form.state.values.production?.lines[0].runtimeMs).toBe(1000);
	expect(session?.form.state.values.production?.lines[1].runtimeMs).toBe(2500);
	expect(session?.form.state.values.production?.lines[0].title).toBe("Original");
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
	const saved = state.saveItem.mock.lastCall?.[0].item;
	expect(saved.production.lines[0].runWhile).toBe(conditionUid);
	expect(saved.production.lines[0].available).toBe(U.daytime);
	expect(saved.production.lines[1]).toMatchObject({
		uid: productionUid,
		available: U.daytime,
		runWhile: conditionUid,
		title: "Copied recipe",
		runtimeMs: 2500,
	});
	expect(saved.counters).toEqual([
		expect.objectContaining({
			uid: counterUid,
			initial: 4.25,
			min: 0,
			max: 10,
		}),
	]);
	expect(saved.conditions[counterConditionIndex]).toMatchObject({
		uid: conditionUid,
		root: {
			type: "counter",
			counterUid,
		},
	});
	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	const removeProduction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionPanelOption"][data-ui-index="1"] [data-ui="StudioCollectionRemove"]',
	);
	if (removeProduction === null) throw new Error("Missing remove Production control.");
	await act(async () => removeProduction.click());
	expect(session?.form.state.values.production?.lines.map(({ uid }) => uid)).toEqual([
		U.originalProduction,
	]);
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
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

it("replaces an Interval Self Order with an Atmosphere and saves only a valid duration without losing its clock", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = () => {
		const authoring = useFormSession();
		session = authoring;
		return (
			<authoring.form.Subscribe selector={(state) => state.values.interval?.[0]}>
				{(timer) =>
					timer === undefined ? null : (
						<TimerActionControl
							value={timer}
							onChangeFn={(value) =>
								authoring.form.setFieldValue("interval", [
									value,
								])
							}
						/>
					)
				}
			</authoring.form.Subscribe>
		);
	};
	const configured = ItemSchema.parse({
		...item,
		production: {
			lines: [
				{
					uid: U.grow,
					title: "Grow",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 1000,
				},
			],
		},
		interval: [
			{
				uid: U.growth,
				intervalMs: 3000,
				type: "sequence",
				outcome: [
					{
						type: "order",
						target: {
							type: "self",
						},
						productionUid: U.grow,
					},
				],
			},
		],
	});
	state.saveItem.mockImplementation(async ({ item: saved }) => {
		state.persisted = saved;
		setFixtureItem(saved);
		return saved;
	});
	state.persisted = configured;
	setFixtureItem(configured);
	const { container, renderSection } = await render(<Probe />);
	await renderSection(<Probe />, "interval");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open line outcomes"]')!.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-action^="edit "]',
			)!
			.click(),
	);
	const fields = container.querySelector('[data-ui="OrderOutcomeFields"]');
	expect(fields?.textContent).toContain("Self uses Water");
	expect(fields?.querySelector<HTMLInputElement>("input")?.value).toContain("Grow");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="clear line outcomes"]')!.click(),
	);
	expect(session!.form.state.values.interval?.[0]).toEqual({
		uid: U.growth,
		intervalMs: 3000,
		available: undefined,
	});
	expect(
		container.querySelector('[data-ui="StudioAddChoiceOption"][data-ui-id="roll"]'),
	).not.toBeNull();
	const clickFn = async (selector: string) => {
		const button = document.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing ${selector}.`);
		await act(async () => button.click());
	};
	await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="sequence"]');
	expect(session?.form.state.values.interval?.[0]).toMatchObject({
		type: "sequence",
		outcome: [],
	});
	await clickFn(
		'[data-action="open collection add options"], [data-action="create collection entry"]',
	);
	await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="atmosphere"]');
	const duration = container.querySelector<HTMLInputElement>(
		'[data-ui="AtmosphereOutcomeDuration"]',
	);
	if (duration === null) throw new Error("Missing Atmosphere duration.");
	await changeInput(duration, "25:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).not.toHaveBeenCalled();
	expect(duration.dataset.uiInvalid).toBe("true");
	await changeInput(duration, "24:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).toHaveBeenCalledOnce();
	expect(state.saveItem.mock.lastCall?.[0].item.interval?.[0]).toMatchObject({
		uid: U.growth,
		intervalMs: 3000,
		type: "sequence",
		outcome: [
			{
				type: "atmosphere",
				atmosphereUid: U.atmosphere,
				duration: 1440,
			},
		],
	});
	await renderSection(<Probe />, "interval");
	await clickFn('[data-action="open line outcomes"]');
	await clickFn('[data-ui-title="Outcomes"] [data-action^="edit outcome"]');
	const savedDuration = container.querySelector<HTMLInputElement>(
		'[data-ui="AtmosphereOutcomeDuration"]',
	);
	if (savedDuration === null) throw new Error("Missing saved Atmosphere duration.");
	expect(savedDuration.value).toBe("24:00");
	await changeInput(savedDuration, "00:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).toHaveBeenCalledTimes(2);
	expect(state.saveItem.mock.lastCall?.[0].item.interval?.[0]).toMatchObject({
		uid: U.growth,
		intervalMs: 3000,
		outcome: [
			{
				type: "atmosphere",
				atmosphereUid: U.atmosphere,
				duration: 0,
			},
		],
	});
});

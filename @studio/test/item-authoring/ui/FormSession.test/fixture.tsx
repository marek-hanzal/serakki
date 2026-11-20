// long-file: 529 lines; one mocked Item Form session harness: module stand-ins, shared project state, canonical config and render helpers share one per-file lifetime.
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { afterAll, beforeAll, afterEach, beforeEach, vi } from "vitest";
import { Form } from "~studio/item-authoring/ui/Form";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const U = {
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

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

// Local draft/section wiring borrows open Shell admission; the actual-Shell suite owns command exclusion.
vi.mock("~studio/authoring-shell/ui/StudioShellNavigationContext", async () => {
	const { createContext } = await import("react");
	return {
		StudioShellNavigationContext: createContext({
			enabled: true,
			canNavigateFn: () => true,
		}),
	};
});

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

vi.mock("~/primitive/ui/LinkButton", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/primitive/ui/LinkButton")>()),
}));
vi.mock("~/primitive/ui/LinkButtonLink", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/primitive/ui/LinkButtonLink")>()),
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

vi.mock("~/primitive/ui/Button", () => ({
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
vi.mock("~/primitive/ui/PrimaryButton", () => ({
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

// Mock factories read this state lazily; Vitest cannot export a `vi.hoisted` binding.
export const state = (() => {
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
})();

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

export const projectFn = (): ProjectPayloadSchema.Type => {
	if (state.project === undefined) throw new Error("Expected project fixture.");
	return state.project;
};

const canonicalFn = (): Pick<ProjectPayloadSchema.Type, "config"> => {
	if (state.canonical === undefined) throw new Error("Expected canonical fixture.");
	return state.canonical;
};

export const setFixtureItem = (item: ItemSchema.Type) => {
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
export const item: ItemSchema.Type = {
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

export const render = async (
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

export const changeInput = async (input: HTMLInputElement, value: string) => {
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

export const selectCounterFn = async (container: HTMLElement, counterTitle: string, scope = "") => {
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

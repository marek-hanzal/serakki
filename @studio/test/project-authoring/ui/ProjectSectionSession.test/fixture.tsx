// long-file: 288 lines; one mocked Project form session harness: Shell, router, Atom, unsaved-changes and control stand-ins share one session state.
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { Effect } from "effect";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";

import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, vi } from "vitest";
import { Outlet } from "@tanstack/react-router";
import { ProjectFormSession } from "~studio/project-authoring/ui/ProjectFormSession";
import { readProjectSectionIdFn } from "~studio/project-authoring/fn/readProjectSectionIdFn";

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

// Routed help has its own real-Router lifecycle proof; this fixture owns the domain state.
vi.mock("~studio/authoring-shell/ui/StudioPageHelp", () => ({
	StudioPageHelp: () => null,
}));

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

vi.mock("@effect/atom-react", () => ({
	scheduleTask: vi.fn(),
	useAtomValue: () => undefined,
}));

// The Project draft saves one config; this stand-in records the accepted request.
vi.mock("~studio/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: saveProjectConfigFx.Props) =>
		Effect.promise(() => state.saveConfig(props)),
}));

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

// This suite owns native draft retention and Project target wiring; real Shell races have a routed suite.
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
			const allowed = await state.requestLeave();
			if (!allowed) return;
			if (state.unsavedSession?.isDirtyFn()) state.unsavedSession.discardFn();
			await state.navigate({
				...target,
				replace: true,
			});
		},
	}),
}));

vi.mock("~studio/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => createElement("span"),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
	const original = await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...original,
		Outlet: () => state.section,
		useNavigate: () => state.navigate,
		useRouter: () => sectionRouter,
		useParams: () => ({
			sectionId: state.sectionId,
		}),
	};
});

vi.mock("~/primitive/ui/LinkButton", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/primitive/ui/LinkButton")>()),
}));
vi.mock("~/primitive/ui/LinkButtonLink", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/primitive/ui/LinkButtonLink")>()),
	LinkButtonLink: ({ children }: { readonly children?: ReactNode }) =>
		createElement("a", null, children),
}));

// This suite proves retained Project drafts; the shared searchable selector owns its own interaction.
vi.mock("~studio/space-authoring/ui/SpaceSelector", () => ({
	SpaceSelector: ({
		spaces,
		value,
		onChangeFn,
		label = "Space",
	}: {
		readonly spaces: readonly {
			readonly uid: number;
			readonly title: string;
		}[];
		readonly value: number;
		readonly onChangeFn: (uid: number) => void;
		readonly label?: string;
	}) =>
		createElement(
			"select",
			{
				"data-label": label,
				value,
				onChange: (event: {
					target: {
						value: string;
					};
				}) => onChangeFn(IdSchema.parse(Number(event.target.value))),
			},
			spaces.map((space) =>
				createElement(
					"option",
					{
						key: space.uid,
						value: space.uid,
					},
					space.title,
				),
			),
		),
}));

vi.mock("~/primitive/ui/Button", () => ({
	Button: ({
		children,
		cursorIntent: _cursorIntent,
		type = "button",
		...props
	}: MockButtonProps) =>
		createElement(
			"button",
			{
				...props,
				type,
			},
			children,
		),
}));
vi.mock("~/primitive/ui/PrimaryButton", () => ({
	PrimaryButton: ({
		children,
		cursorIntent: _cursorIntent,
		type = "button",
		...props
	}: MockButtonProps) =>
		createElement(
			"button",
			{
				...props,
				type,
			},
			children,
		),
}));

// Mock factories read this state lazily; Vitest cannot export a `vi.hoisted` binding.
export const state = (() => {
	let project: ProjectPayloadSchema.Type | undefined;
	let section: ReactNode;
	let unsavedSession:
		| {
				readonly saveFn: () => Promise<boolean>;
				readonly discardFn: () => void;
				readonly isDirtyFn: () => boolean;
		  }
		| undefined;
	return {
		navigate: vi.fn().mockResolvedValue(undefined),
		project,
		requestLeave: vi.fn().mockResolvedValue(true),
		saveConfig: vi.fn(
			async ({
				config,
			}: {
				readonly config: GameConfigSchema.Type;
				readonly expectedRevision: number;
			}) => config,
		),
		section,
		sectionId: "general",
		unsavedSession,
	};
})();

const sectionRouter = {
	buildLocation: (options: object) => options,
	state: {
		location: {},
	},
	matchRoutes: () => [
		{
			routeId: "/_app/studio/$projectId/project/form",
			params: {
				projectId: state.project?.projectId,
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

vi.mock("~studio/project-authoring/fx/readProjectFx", () => ({
	readProjectFx: () => Effect.succeed(state.project),
}));

vi.mock("~studio/authoring-form/ui/ResourceReferenceControl", () => ({
	ResourceReferenceControl: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

export const roots: Array<ReturnType<typeof createRoot>> = [];
// The mocked router supplies the section segment the project form route binds.
export const StudioProjectForm = () => (
	<ProjectFormSession sectionId={readProjectSectionIdFn(state.sectionId)}>
		<Outlet />
	</ProjectFormSession>
);

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	state.navigate.mockClear();
	state.requestLeave.mockReset().mockResolvedValue(true);
	state.saveConfig.mockReset().mockImplementation(async ({ config }) => config);
	state.sectionId = "general";
	state.unsavedSession = undefined;
});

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

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

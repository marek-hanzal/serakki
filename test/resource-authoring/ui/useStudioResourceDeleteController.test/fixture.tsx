import { createRootRoute, createRouter, createMemoryHistory } from "@tanstack/react-router";
import { useMemo } from "react";
import { Effect } from "effect";
import { vi } from "vitest";
import type { deleteStudioResourceFx } from "~/resource-authoring/fx/deleteStudioResourceFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	return {
		deleteFx:
			vi.fn<
				(
					props: Parameters<typeof deleteStudioResourceFx>[0],
				) => Effect.Effect<void, unknown>
			>(),
		project,
		resourceUid: "",
		departedFn: async (): Promise<void> => undefined,
	};
});
export const lower = state;
vi.mock("~/resource-authoring/fx/deleteStudioResourceFx", () => ({
	deleteStudioResourceFx: state.deleteFx,
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: Effect.runPromiseExit,
		runSync: Effect.runSync,
	},
}));
vi.mock("@effect/atom-react", async (originalFn) => {
	const { createContext } = await import("react");
	return {
		...(await originalFn<typeof import("@effect/atom-react")>()),
		RegistryContext: createContext({
			get: () => state.project,
		}),
	};
});
vi.mock("~/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
vi.mock("@tanstack/react-router", async (originalFn) => ({
	...(await originalFn<typeof import("@tanstack/react-router")>()),
	useRouter: () => routerFixture,
}));
import { useStudioResourceDeleteController } from "~/resource-authoring/ui/useStudioResourceDeleteController";

const routerFixture = {
	history: {
		location: {},
		block: () => () => undefined,
	},
	state: {
		location: {},
	},
	matchRoutes: () => [
		{
			routeId: "/desktop/studio/$projectId/images/$resourceUid/detail/delete",
			params: {
				projectId: state.project?.projectId,
				resourceUid: state.resourceUid,
			},
		},
	],
	commitLocation: () => state.departedFn(),
};

const target = createRouter({
	routeTree: createRootRoute(),
	history: createMemoryHistory(),
}).buildLocation({
	to: "/desktop/games",
});
const buildReturnTargetFn = () => target;

export namespace useFixtureDelete {
	export interface Props {
		readonly projectId: string;
		readonly expectedRevision: number;
		readonly resourceUid: string;
		readonly canDelete: boolean;
		readonly onDeletedFn: () => Promise<void>;
	}
}
/** The Cause tests isolate the Effect result boundary; routed tests own real navigation admission. */
export const useFixtureDelete = ({
	projectId,
	expectedRevision,
	resourceUid,
	canDelete,
	onDeletedFn,
}: useFixtureDelete.Props) => {
	const project = useMemo(
		() => ({
			projectId,
			revision: expectedRevision,
			title: "Delete test",
			createdAtMs: 1,
			updatedAtMs: 1,
			version: {
				major: 1,
				minor: 0,
			},
			config: prepareGameConfigFn(studioTestPayload.config),
			resources: [
				{
					uid: resourceUid,
					type: "image" as const,
					title: resourceUid,
					size: 1,
					version: "1",
				},
			],
		}),
		[
			projectId,
			expectedRevision,
			resourceUid,
		],
	);
	state.project = project;
	state.resourceUid = resourceUid;
	state.departedFn = onDeletedFn;

	return useStudioResourceDeleteController({
		project,
		type: "image",
		resourceUid,
		canDelete,
		buildReturnTargetFn,
	});
};

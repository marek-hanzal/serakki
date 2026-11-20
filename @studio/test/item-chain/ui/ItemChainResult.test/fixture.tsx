import { timeConditions } from "~test/condition/support/timeConditions";
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphNode } from "~studio/graph/type/GraphNode";

export const chainItems = [
	{
		uid: 101,
		title: "A",
	},
	{
		uid: 102,
		title: "B",
	},
	{
		uid: 103,
		title: "C",
	},
] as const;
export const conditions = timeConditions({
	daytime: 1101,
	daytimeRuleSet: 1102,
	nighttime: 1103,
	nighttimeRuleSet: 1104,
}).conditions;

vi.mock("~studio/graph/ui/GraphNodeReference", async (importOriginal) => {
	const { GraphNodeReference } =
		await importOriginal<typeof import("~studio/graph/ui/GraphNodeReference")>();
	return {
		GraphNodeReference: ({ id, node }: { readonly id: string; readonly node?: GraphNode }) => (
			<span
				data-node-id={id}
				data-node-title={node?.title}
			>
				<GraphNodeReference
					id={id}
					node={node}
				/>
			</span>
		),
	};
});
vi.mock("~studio/studio-entry/ui/useStudioEntry", () => ({
	useStudioEntry: () => "/studio/$projectId",
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => <span />,
}));
vi.mock("~studio/studio-control/ui/ButtonLink", () => ({
	ButtonLink: ({
		to,
		params,
		search,
		children,
	}: {
		readonly to: string;
		readonly params?: Readonly<Record<string, string | number>>;
		readonly search?: Readonly<Record<string, unknown>>;
		readonly children: ReactNode;
	}) => (
		<a
			data-to={to}
			data-params={JSON.stringify(params)}
			data-search={JSON.stringify(search)}
		>
			{children}
		</a>
	),
}));
vi.mock("~studio/item-authoring/ui/SelectorDetail", () => ({
	SelectorDetail: ({
		selector,
	}: {
		selector: {
			itemUid?: number;
			groupUid?: number;
		};
	}) => <span>{selector.itemUid ?? selector.groupUid}</span>,
}));
vi.mock("~studio/graph/ui/GraphOriginLink", () => ({
	GraphOriginLink: ({ edge }: { readonly edge: GraphEdge }) => (
		<span data-origin-edge={edge.id} />
	),
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: "project",
		config: {
			spaces: [
				{
					uid: 201,
					title: "Room A",
				},
			],
			atmospheres: [],
			itemById: new Map(
				chainItems.map(({ uid, title }) => [
					uid,
					{
						conditions: uid === 101 ? conditions : [],
						uid,

						counters: [
							{
								uid: 701,
								title: "Fuel",
							},
						],
						title,
						artwork: {
							materialUid: 801,
							scale: 0.8,
						},
					},
				]),
			),
		},
	}),
}));

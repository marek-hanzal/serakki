import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ArrowUpRight } from "lucide-react";
import { match } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

/** Authored occurrence coordinates become a Studio destination, never a printed config path. */
export const GraphOriginLink = ({
	edge,
	operation,
	label,
}: {
	readonly edge: GraphEdge;
	readonly operation?: GraphOperation;
	readonly label?: string;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const annotations = edge.annotations;
	const className =
		"min-h-0 min-w-0 justify-start border-0 bg-transparent p-0 text-left text-xs text-muted shadow-none hover:bg-transparent hover:text-accent";
	if (operation !== undefined) {
		const ownerUid = operation.owner.slice(5);
		const owner = project.config.itemById.get(ownerUid);
		if (owner === undefined) return null;
		const sectionId = match(operation)
			.with(
				{
					kind: "line",
				},
				({ data }) => readLineSectionFn(data),
			)
			.with(
				{
					kind: "merge",
				},
				() => "merges" as const,
			)
			.with(
				{
					kind: "lifetime",
				},
				() => "lifetime" as const,
			)
			.with(
				{
					kind: "interval",
				},
				() => "interval" as const,
			)
			.with(
				{
					kind: "depletion",
				},
				() => "units" as const,
			)
			.exhaustive();
		const location = [
			owner.title,
			match(operation)
				.with(
					{
						kind: "line",
					},
					({ data }) => data.title,
				)
				.with(
					{
						kind: "merge",
					},
					({ source }) => `Merge ${Number(source[3]) + 1}`,
				)
				.with(
					{
						kind: "lifetime",
					},
					() => "Lifetime",
				)
				.with(
					{
						kind: "interval",
					},
					() => "Interval",
				)
				.with(
					{
						kind: "depletion",
					},
					() => "Units",
				)
				.exhaustive(),
		];
		for (const [label, index] of [
			[
				"Input",
				annotations.inputIndex,
			],
			[
				"Output set",
				annotations.setIndex,
			],
			[
				"Roll",
				annotations.rollIndex,
			],
			[
				"Outcome",
				annotations.outcomeIndex,
			],
			[
				"Rule",
				annotations.ruleIndex,
			],
			[
				"Condition",
				annotations.whenIndex,
			],
		] as const)
			if (index !== undefined) location.push(`${label} ${index + 1}`);
		return (
			<ButtonLink
				data-action={`edit item ${owner.uid} ${sectionId}`}
				from={studioEntry}
				className={className}
				data-ui="StudioGraphOriginLink"
				title={location.join(" › ")}
				to="./items/$itemUid/form/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: owner.uid,
					sectionId,
				}}
				search={{
					lineUid: operation.kind === "line" ? operation.data.uid : undefined,
					merge: operation.kind === "merge" ? Number(operation.source[3]) : undefined,
					input: annotations.inputIndex,
					rule: annotations.ruleIndex,
					when: annotations.whenIndex,
					outcomeSet: annotations.setIndex,
					outcomeRoll: annotations.rollIndex,
					outcomeIndex: annotations.outcomeIndex,
				}}
			>
				<span>{label ?? location.join(" › ")}</span>
				<ArrowUpRight className="size-3 shrink-0" />
			</ButtonLink>
		);
	}
	if (edge.kind === "template-item" || edge.kind === "template-atmosphere") {
		const template = project.config.templates?.find(
			(entry) => `template:${entry.uid}` === edge.from,
		);
		if (template === undefined) return null;
		return (
			<ButtonLink
				data-action={`open template ${template.uid} ${edge.kind === "template-atmosphere" ? "atmosphere" : "board"}`}
				from={studioEntry}
				className={className}
				data-ui="StudioGraphOriginLink"
				to="./templates/$templateUid/detail/$sectionId"
				params={{
					projectId: project.projectId,
					templateUid: template.uid,
					sectionId: edge.kind === "template-atmosphere" ? "atmosphere" : "board",
				}}
			>
				<span>
					{label ?? (
						<>
							{template.title} ›{" "}
							{edge.kind === "template-atmosphere" ? "Atmosphere" : "Board"}
							{annotations.position === undefined
								? ""
								: ` · (${annotations.position.x}, ${annotations.position.y})`}
						</>
					)}
				</span>
				<ArrowUpRight className="size-3 shrink-0" />
			</ButtonLink>
		);
	}
	if (edge.kind === "start-space" || edge.kind === "start-template")
		return (
			<ButtonLink
				data-action="edit starting configuration"
				from={studioEntry}
				className={className}
				data-ui="StudioGraphOriginLink"
				to="./project/form/$sectionId"
				params={{
					projectId: project.projectId,
					sectionId: "board",
				}}
			>
				<span>
					{label ?? (
						<>
							Starting configuration ›{" "}
							{edge.source[1] === "currentSpace" ? "Current space" : "Spaces"}
						</>
					)}
				</span>
				<ArrowUpRight className="size-3 shrink-0" />
			</ButtonLink>
		);
	return null;
};

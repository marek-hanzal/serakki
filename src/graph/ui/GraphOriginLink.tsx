import { AtmosphereDetailReference } from "~/atmosphere-authoring/ui/AtmosphereDetailReference";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ArrowUpRight } from "lucide-react";
import { match, P } from "ts-pattern";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import type { SectionId } from "~/item-authoring/type/SectionId";

/** An executable operation still keeps definition-authored inputs and outcomes at their own location. */
const readLineOriginFn = (
	operation: Extract<
		GraphOperation,
		{
			readonly kind: "line";
		}
	>,
): {
	readonly sectionId: SectionId;
	readonly productionUid?: string;
	readonly reactionUid?: string;
	readonly interaction?: number;
} => {
	return match(operation.execution)
		.returnType<{
			readonly sectionId: SectionId;
			readonly productionUid?: string;
			readonly reactionUid?: string;
			readonly interaction?: number;
		}>()
		.with(
			{
				type: "production",
			},
			({ sourceUid }) => ({
				sectionId: "production",
				productionUid: sourceUid,
			}),
		)
		.with(
			{
				type: "interval",
			},
			() => ({
				sectionId: "interval",
			}),
		)
		.with(
			{
				type: "reaction",
			},
			({ sourceUid }) => ({
				sectionId: "reactions",
				reactionUid: sourceUid,
			}),
		)
		.with(
			{
				type: "interaction",
			},
			({ interactionOn }) => ({
				sectionId: interactionOn,
				interaction: Number(operation.source[3]),
			}),
		)
		.with(
			{
				type: "lifetime",
			},
			() => ({
				sectionId: "lifetime",
			}),
		)
		.exhaustive();
};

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
	return match({
		operation,
		edge,
	})

		.with(
			{
				operation: {
					owner: P.string.startsWith("space:"),
				},
			},
			({ operation }) => {
				const space = project.config.spaces.find(
					(entry) => `space:${entry.uid}` === operation.owner,
				);
				if (space === undefined) return null;
				const sectionId = match(operation)
					.with(
						{
							kind: "reaction",
						},
						() => "reactions" as const,
					)
					.with(
						{
							kind: "interval",
						},
						() => "interval" as const,
					)
					.with(
						{
							kind: "lifetime",
						},
						() => "lifetime" as const,
					)
					.with(
						{
							kind: "line",
						},
						(line) =>
							match(readLineOriginFn(line).sectionId)
								.with("reactions", "interval", "lifetime", (section) => section)
								.otherwise(() => "general" as const),
					)
					.otherwise(() => "general" as const);
				return (
					<ButtonLink
						data-action={`edit space ${space.uid} ${sectionId}`}
						from={studioEntry}
						className={className}
						data-ui="StudioGraphOriginLink"
						to="./spaces/$spaceUid/form/$sectionId"
						params={{
							projectId: project.projectId,
							spaceUid: space.uid,
							sectionId,
						}}
						search={{
							lineUid: operation.kind === "line" ? operation.data.uid : undefined,
							outcomeSet:
								operation.kind === "interval" ? annotations.setIndex : undefined,
							outcomeRoll:
								operation.kind === "interval" ? annotations.rollIndex : undefined,
							outcomeIndex: match(operation)
								.with(
									{
										kind: P.union("interval", "lifetime", "reaction"),
										data: {
											type: P.union("sequence", "roll", "roll-set"),
										},
									},
									() => annotations.outcomeIndex,
								)
								.otherwise(() => undefined),
							reactionUid: match(operation)
								.with(
									{
										kind: "reaction",
									},
									({ data }) => data.uid,
								)
								.with(
									{
										kind: "line",
										execution: {
											type: "reaction",
										},
									},
									({ execution }) => execution.sourceUid,
								)
								.otherwise(() => undefined),
						}}
					>
						<span>
							{label ??
								`${space.title} › ${sectionId}${operation.kind === "line" ? ` › ${operation.data.title}` : ""}`}
						</span>
						<ArrowUpRight className="size-3 shrink-0" />
					</ButtonLink>
				);
			},
		)
		.with(
			{
				operation: P.nonNullable,
			},
			({ operation }) => {
				const ownerUid = operation.owner.slice(5);
				const owner = project.config.itemById.get(ownerUid);
				if (owner === undefined) return null;
				const target = match(operation)
					.with(
						{
							kind: "line",
						},
						(line) => readLineOriginFn(line),
					)
					.with(
						{
							kind: "interaction",
						},
						({ source, data }) => ({
							sectionId: data.on,
							interaction: Number(source[3]),
						}),
					)
					.with(
						{
							kind: "interaction-branch",
						},
						({ source, interaction }) => ({
							sectionId: interaction.on,
							interaction: Number(source[3]),
						}),
					)
					.with(
						{
							kind: "reaction",
						},
						({ data }) => ({
							sectionId: "reactions" as const,
							reactionUid: data.uid,
						}),
					)
					.with(
						{
							kind: "lifetime",
						},
						() => ({
							sectionId: "lifetime" as const,
						}),
					)
					.with(
						{
							kind: "interval",
						},
						() => ({
							sectionId: "interval" as const,
						}),
					)
					.exhaustive();
				const { sectionId } = target;
				const location = [
					owner.title,
					match(operation)
						.with(
							{
								kind: P.union("line", "reaction"),
							},
							({ data }) => data.title,
						)
						.with(
							{
								kind: "interaction",
							},
							({ source }) => `Interaction ${Number(source[3]) + 1}`,
						)
						.with(
							{
								kind: "interaction-branch",
							},
							({ branch }) =>
								branch === "dragged" ? "Dragged Outputs" : "Target Outputs",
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
							productionUid: match(target)
								.with(
									{
										productionUid: P.string,
									},
									({ productionUid }) => productionUid,
								)
								.otherwise(() => undefined),
							reactionUid: match(target)
								.with(
									{
										reactionUid: P.string,
									},
									({ reactionUid }) => reactionUid,
								)
								.otherwise(() => undefined),
							interaction: match(target)
								.with(
									{
										interaction: P.number,
									},
									({ interaction }) => interaction,
								)
								.otherwise(() => undefined),
							input: annotations.inputIndex,
							interactionBranch:
								operation.kind === "interaction-branch"
									? operation.branch
									: undefined,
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
			},
		)
		.with(
			{
				edge: {
					kind: "background-material",
				},
			},
			() => (
				<AtmosphereDetailReference atmosphereUid={edge.from.slice("atmosphere:".length)} />
			),
		)
		.with(
			{
				edge: {
					kind: P.union("space-item", "space-atmosphere"),
				},
			},
			() => {
				const space = project.config.spaces?.find(
					(entry) => `space:${entry.uid}` === edge.from,
				);
				if (space === undefined) return null;
				return (
					<ButtonLink
						data-action={`open space ${space.uid} ${edge.kind === "space-atmosphere" ? "atmosphere" : "board"}`}
						from={studioEntry}
						className={className}
						data-ui="StudioGraphOriginLink"
						to="./spaces/$spaceUid/detail/$sectionId"
						params={{
							projectId: project.projectId,
							spaceUid: space.uid,
							sectionId: edge.kind === "space-atmosphere" ? "atmosphere" : "board",
						}}
					>
						<span>
							{label ?? (
								<>
									{space.title} ›{" "}
									{edge.kind === "space-atmosphere" ? "Atmosphere" : "Board"}
									{annotations.position === undefined
										? ""
										: ` · (${annotations.position.x}, ${annotations.position.y})`}
								</>
							)}
						</span>
						<ArrowUpRight className="size-3 shrink-0" />
					</ButtonLink>
				);
			},
		)
		.with(
			{
				edge: {
					kind: "start-space",
				},
			},
			() => (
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
								{edge.source[1] === "currentSpaceUid" ? "Current space" : "Spaces"}
							</>
						)}
					</span>
					<ArrowUpRight className="size-3 shrink-0" />
				</ButtonLink>
			),
		)
		.otherwise(() => null);
};

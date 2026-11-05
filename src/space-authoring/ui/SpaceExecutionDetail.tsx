import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { readCounterInputPresentationFn } from "~/production-authoring/fn/readCounterInputPresentationFn";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";

/** Read-only authored behavior; no feasibility or live execution state is inferred here. */
export const SpaceExecutionDetail = ({
	space,
	section,
	conditionUid,
}: {
	readonly space: SpaceSchema.Type;
	readonly section: SpaceSection;
	readonly conditionUid?: string;
}) => {
	const { config } = useStudioProject();
	const linesFn = (lines: readonly LineReferenceSchema.Type[]) =>
		lines.length === 0 ? (
			<p className="text-muted">No Lines selected.</p>
		) : (
			<ul className="grid gap-2">
				{lines.map(({ lineUid, weight }) => (
					<li key={lineUid}>
						{space.lines.find(({ uid }) => uid === lineUid)?.title ?? lineUid} · weight{" "}
						{weight}
					</li>
				))}
			</ul>
		);
	const content = match(section)
		.with("lines", () =>
			space.lines.map((line) => (
				<StudioRootCard
					key={line.uid}
					dataUi="SpaceLineDetail"
				>
					<h2 className="font-semibold">{line.title}</h2>
					<p>{line.description}</p>
					<p className="text-sm text-muted">
						Enable:{" "}
						{space.conditions.find(({ uid }) => uid === line.enable)?.title ??
							line.enable}{" "}
						· Disable:{" "}
						{space.conditions.find(({ uid }) => uid === line.disable)?.title ??
							line.disable}
					</p>
					<ul className="grid gap-2">
						{line.input.map((input, index) => (
							<li key={index}>
								{match(input)
									.with(
										{
											type: "materials",
										},
										(input) =>
											`${input.mode} · ${readSelectorLabelFn({
												selector: input.query.selector,
												items: config.itemById,
											})} · ${input.quantity} · ${input.query.distance}`,
									)
									.with(
										{
											type: "counter",
										},
										(input) =>
											readCounterInputPresentationFn({
												input,
												items: config.itemById,
											}).label,
									)
									.exhaustive()}
							</li>
						))}
					</ul>
					{readOutcomeSetsFn(line.outcome).map((set, setIndex) => (
						<div
							className="grid gap-2"
							key={setIndex}
						>
							<h3 className="font-semibold">
								{match(set)
									.with(
										{
											weight: P.number,
										},
										({ weight }) =>
											`Outcome set ${setIndex + 1} · weight ${weight}`,
									)
									.otherwise(() => "Outcomes")}
							</h3>
							{readOutcomeRollsFn(set).map((roll, rollIndex) => (
								<ul
									className="grid gap-1"
									key={rollIndex}
								>
									{roll.outcome.map((outcome, index) => {
										const presentation = readOutcomePresentationFn({
											outcome,
											items: config.itemById,
											conditions: space.conditions,
											spaces: config.spaces,
											playlists: config.music?.playlists,
											atmospheres: config.atmospheres,
											readItemLabelFn: (uid, fallback) =>
												config.itemById.get(uid)?.title ?? fallback,
										});
										return (
											<li key={index}>
												{presentation.label} · {presentation.summary}
											</li>
										);
									})}
								</ul>
							))}
						</div>
					))}
				</StudioRootCard>
			)),
		)
		.with("conditions", () =>
			space.conditions
				.filter(({ uid }) => uid === conditionUid)
				.map((condition) => (
					<StudioRootCard
						key={condition.uid}
						dataUi="SpaceConditionDetail"
					>
						<h2 className="font-semibold">{condition.title}</h2>
						<RuleSummary condition={condition} />
					</StudioRootCard>
				)),
		)
		.with("reactions", () =>
			(space.reactions ?? []).map((reaction) => (
				<StudioRootCard
					key={reaction.uid}
					dataUi="SpaceReactionDetail"
				>
					<h2 className="font-semibold">{reaction.title}</h2>
					<p>
						Condition:{" "}
						{space.conditions.find(({ uid }) => uid === reaction.conditionUid)?.title ??
							reaction.conditionUid}
					</p>
					{linesFn(reaction.lines)}
				</StudioRootCard>
			)),
		)
		.with("interval", () =>
			space.interval === undefined ? null : (
				<StudioRootCard dataUi="SpaceIntervalDetail">
					<p>Every {space.interval.intervalMs / 1000} seconds; one attempt per pulse.</p>
					{linesFn(space.interval.lines)}
				</StudioRootCard>
			),
		)
		.with("lifetime", () =>
			space.lifetime === undefined ? null : (
				<StudioRootCard dataUi="SpaceLifetimeDetail">
					<p>
						One attempt after {space.lifetime.durationMs / 1000} seconds. The Space
						remains active.
					</p>
					{linesFn(space.lifetime.lines)}
				</StudioRootCard>
			),
		)
		.otherwise(() => null);
	return (
		<div
			className="grid gap-4"
			data-ui="SpaceExecutionDetail"
		>
			{content === null || (Array.isArray(content) && content.length === 0) ? (
				<p className="text-muted">Nothing configured.</p>
			) : (
				content
			)}
		</div>
	);
};

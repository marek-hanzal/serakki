import { match } from "ts-pattern";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { RuleSummary } from "~/rule/ui/RuleSummary";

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
	const content = match(section)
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

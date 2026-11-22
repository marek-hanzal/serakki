import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";

/** Links one optional owner-local Available gate to its Rules in the Conditions section. */
export const ConditionReferenceDetail = ({
	conditionUid,
	item,
}: {
	readonly conditionUid: IdSchema.Type | undefined;
	readonly item: ItemSchema.Type;
}) => {
	const project = useStudioProject();
	if (conditionUid === undefined) return null;
	const condition = item.conditions.find(({ uid }) => uid === conditionUid);
	return (
		<div data-ui="StudioConditionReferenceDetail">
			<FactList>
				<Fact
					label="Available"
					value={
						condition === undefined ? (
							"Condition not found."
						) : (
							<ButtonLink
								data-action={`open condition ${conditionUid}`}
								to="/studio/$projectId/items/$itemUid/detail/$sectionId"
								params={{
									projectId: project.projectId,
									itemUid: item.uid,
									sectionId: "conditions",
								}}
								search={{
									conditionUid,
								}}
								className="min-h-0 w-fit justify-start border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent"
							>
								{condition.title}
							</ButtonLink>
						)
					}
				/>
			</FactList>
		</div>
	);
};

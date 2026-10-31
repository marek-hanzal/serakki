import { GitBranch, ListChecks, Sparkles } from "lucide-react";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { Status } from "~/ui/ui/Status";

/** Reads only this Item's saved logic; Edit returns to the shared Item draft. */
export const ItemLogicDetail = ({
	item,
	section,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly section: "rulesets" | "conditions" | "influences";
	readonly selectedUid?: string;
}) =>
	match(section)
		.with("rulesets", () =>
			item.ruleSets.length === 0 ? (
				<Status
					icon={ListChecks}
					variant="flat"
					size="large"
					title="No RuleSets configured"
				/>
			) : (
				<StudioCollectionSelector
					key={`${item.uid}:${selectedUid ?? ""}`}
					dataUi="StudioItemRuleSetsDetail"
					label="RuleSets"
					count={item.ruleSets.length}
					navigationCard
					initialSelectedIndex={Math.max(
						0,
						item.ruleSets.findIndex(({ uid }) => uid === selectedUid),
					)}
					itemLabelFn={(index) => item.ruleSets[index].title}
					itemSearchTermsFn={(index) => [
						item.ruleSets[index].uid,
					]}
				>
					{(index) => (
						<StudioFormCard>
							<RuleSummary
								ownerItem={item}
								ruleSet={item.ruleSets[index]}
								wrap
							/>
						</StudioFormCard>
					)}
				</StudioCollectionSelector>
			),
		)
		.with("conditions", () =>
			item.conditions.length === 0 ? (
				<Status
					icon={GitBranch}
					variant="flat"
					size="large"
					title="No Conditions configured"
				/>
			) : (
				<StudioCollectionSelector
					key={`${item.uid}:${selectedUid ?? ""}`}
					dataUi="StudioItemConditionsDetail"
					label="Conditions"
					count={item.conditions.length}
					navigationCard
					initialSelectedIndex={Math.max(
						0,
						item.conditions.findIndex(({ uid }) => uid === selectedUid),
					)}
					itemLabelFn={(index) => item.conditions[index].title}
					itemSearchTermsFn={(index) => [
						item.conditions[index].uid,
					]}
				>
					{(index) => (
						<StudioFormCard>
							<RuleSummary
								ownerItem={item}
								condition={item.conditions[index]}
								ruleSets={item.ruleSets}
								wrap
							/>
						</StudioFormCard>
					)}
				</StudioCollectionSelector>
			),
		)
		.with("influences", () =>
			item.influences.length === 0 ? (
				<Status
					icon={Sparkles}
					variant="flat"
					size="large"
					title="No Influences configured"
				/>
			) : (
				<StudioCollectionSelector
					key={`${item.uid}:${selectedUid ?? ""}`}
					dataUi="StudioItemInfluencesDetail"
					label="Influences"
					count={item.influences.length}
					navigationCard
					initialSelectedIndex={Math.max(
						0,
						item.influences.findIndex(({ uid }) => uid === selectedUid),
					)}
					itemLabelFn={(index) => item.influences[index].title}
					itemSearchTermsFn={(index) => [
						item.influences[index].uid,
					]}
				>
					{(index) => {
						const influence = item.influences[index];
						const condition = item.conditions.find(
							({ uid }) => uid === influence.conditionUid,
						);
						return (
							<StudioFormCard>
								<FactList>
									<Fact
										label="Change"
										value={readInfluenceChangeLabelFn(influence.modifier)}
									/>
									<Fact
										label="Condition"
										value={
											condition === undefined
												? "Condition not found."
												: condition.title
										}
									/>
								</FactList>
								{condition === undefined ? null : (
									<RuleSummary
										ownerItem={item}
										condition={condition}
										ruleSets={item.ruleSets}
										wrap
									/>
								)}
							</StudioFormCard>
						);
					}}
				</StudioCollectionSelector>
			),
		)
		.exhaustive();

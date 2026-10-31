import { Sparkles } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { Status } from "~/ui/ui/Status";

interface LineInfluencesControlProps {
	readonly value: LineSchema.Type["influences"];
	readonly error?: string;
	readonly onChangeFn: (value: LineSchema.Type["influences"]) => void;
}

/** Edits only a Line's bindings; shared Influence settings remain in their own catalog. */
export const LineInfluencesControl = ({ value, error, onChangeFn }: LineInfluencesControlProps) => {
	const project = useStudioProject();
	const references = value ?? [];
	const addOptions = project.config.influences
		.filter(({ uid }) => !references.includes(uid))
		.map((influence) => ({
			id: influence.uid,
			label: influence.title,
			description: readInfluenceChangeLabelFn(influence.modifier),
			icon: <Sparkles className="size-5" />,
			onSelectFn: () =>
				onChangeFn([
					...references,
					influence.uid,
				]),
		}));
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="LineInfluencesControl"
		>
			<StudioCollectionSelector
				label="Influences"
				error={error}
				count={references.length}
				itemLabelFn={(index) =>
					project.config.influences.find(({ uid }) => uid === references[index])?.title ??
					"Influence not found."
				}
				itemSearchTermsFn={(index) => [
					references[index] ?? "",
				]}
				addOptions={addOptions}
				onRemoveFn={(index) => {
					const next = references.filter((_, current) => current !== index);
					onChangeFn(next.length === 0 ? undefined : next);
				}}
			>
				{(index) => {
					const influence = project.config.influences.find(
						({ uid }) => uid === references[index],
					);
					if (influence === undefined) return null;
					const condition = project.config.conditions.find(
						({ uid }) => uid === influence.conditionUid,
					);
					return (
						<FactList>
							<Fact
								label="Condition"
								value={condition?.title ?? "Condition not found."}
							/>
							<Fact
								label="Change"
								value={readInfluenceChangeLabelFn(influence.modifier)}
							/>
						</FactList>
					);
				}}
			</StudioCollectionSelector>
			{references.length === 0 ? (
				<Status
					icon={Sparkles}
					size="large"
					variant="flat"
					title="No Influences"
				/>
			) : null}
		</div>
	);
};

import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
import { useSpaceDestinationController } from "~/authoring-form/ui/useSpaceDestinationController";
import { TemplateSelector } from "~/template-authoring/ui/TemplateSelector";
import type { ReactNode } from "react";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { match, P } from "ts-pattern";

interface SpaceDestinationControlProps extends useSpaceDestinationController.Props {
	readonly description?: ReactNode;
	readonly error?: string;
	readonly kindEditable?: boolean;
	readonly trailing?: ReactNode;
	readonly layout?: "stacked" | "columns";
}

/** Shared authored destination choice for navigation outcomes and receiver transport. */
export const SpaceDestinationControl = ({
	value,
	onChangeFn,
	description,
	error,
	kindEditable = true,
	trailing,
	layout = "stacked",
}: SpaceDestinationControlProps) => {
	const translator = useTranslator();
	const { kind, templates, changeKindFn, changeTemplateFn } = useSpaceDestinationController({
		value,
		onChangeFn,
	});
	const destination = match(value)
		.with(P.number, (space) => (
			<StudioNumberControl
				label={translator.textFn("Space number")}
				description={<Mx label="Space number help" />}
				min={0}
				max={AuthoredSpaceSchema.maxValue ?? undefined}
				value={space}
				onChangeFn={onChangeFn}
				error={error}
				trailing={trailing}
			/>
		))
		.with("previous", () => null)
		.with(
			{
				type: "inventory",
			},
			({ templateUid }) => (
				<TemplateSelector
					templates={templates}
					value={templateUid}
					onChangeFn={changeTemplateFn}
					error={error}
				/>
			),
		)
		.exhaustive();
	return (
		<div
			className="grid min-w-0 content-start items-start gap-1.5 data-[ui-layout=columns]:grid-cols-2 data-[ui-layout=columns]:gap-x-[var(--ak-panel-padding)]"
			{...readDataUiFn({
				dataUi: "SpaceDestinationControl",
				state: {
					layout,
				},
			})}
		>
			{kindEditable ? (
				<StudioChoiceControl
					label={translator.textFn("Target space")}
					description={description}
					error={value === "previous" ? error : undefined}
					value={kind}
					options={[
						{
							value: "exact",
							label: translator.textFn("Space"),
						},
						{
							value: "previous",
							label: translator.textFn("Previous Space"),
						},
						{
							value: "inventory",
							label: translator.textFn("Inventory"),
						},
					]}
					onChangeFn={changeKindFn}
				/>
			) : null}
			{kindEditable || kind !== "previous" ? (
				<div
					className={
						kindEditable
							? "min-w-0 min-h-[calc(1.25rem+var(--ak-control-min-height))]"
							: "min-w-0"
					}
				>
					{destination}
				</div>
			) : null}
		</div>
	);
};

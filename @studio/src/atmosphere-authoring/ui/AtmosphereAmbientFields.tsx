import { Sun } from "lucide-react";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";

const readAmbientSummaryFn = ({ board, items }: AtmosphereLightingFrameSchema.Type) => {
	if (!Number.isFinite(board.intensity) || !Number.isFinite(items.intensity)) return "Configured";
	if (board.intensity === 0 && items.intensity === 0) return "No ambient light";
	return `Board ${board.intensity} · Items ${items.intensity}`;
};

const ambientSections = [
	{
		key: "board",
		title: "Board ambient",
	},
	{
		key: "items",
		title: "Item ambient",
	},
] as const;

/** Edits one timeline phase's Board and Item ambient light in its own detail pane. */
export const AtmosphereAmbientFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type;
	readonly onChangeFn: (frame: AtmosphereLightingFrameSchema.Type) => void;
}) => (
	<StudioFormDetailPanel
		title="Ambient"
		icon={Sun}
		selectionKey="ambient"
		triggerFn={(openFn) => (
			<StudioPanelOpenButton
				data-action="open atmosphere ambient"
				label="Ambient"
				summary={readAmbientSummaryFn(value)}
				icon={Sun}
				onOpenFn={openFn}
			/>
		)}
	>
		{() => (
			<div className="grid gap-6">
				{ambientSections.map(({ key, title }) => {
					const ambient = value[key];
					return (
						<section
							key={key}
							className="grid min-w-0 gap-3"
							data-ui="StudioFormSection"
						>
							<FormSectionDivider
								title={title}
								description={
									readFieldMetaFn(AtmosphereLightingFrameSchema.shape[key])
										.description
								}
								variant="secondary"
							/>
							<div className="grid grid-cols-2 gap-4">
								<StudioValueField
									label="Color"
									field={AtmosphereAmbientSchema.shape.color}
								>
									<input
										type="color"
										value={ambient.color}
										title={`Choose ${title.toLowerCase()} color`}
										className={`${StudioInputClassName} cursor-pointer p-1`}
										onChange={(event) =>
											onChangeFn({
												...value,
												[key]: {
													...ambient,
													color: event.currentTarget.value.toUpperCase(),
												},
											})
										}
									/>
								</StudioValueField>
								<StudioNumberControl
									label="Intensity"
									field={AtmosphereAmbientSchema.shape.intensity}
									value={ambient.intensity}
									step={0.05}
									onChangeFn={(intensity) =>
										onChangeFn({
											...value,
											[key]: {
												...ambient,
												intensity,
											},
										})
									}
								/>
							</div>
						</section>
					);
				})}
			</div>
		)}
	</StudioFormDetailPanel>
);

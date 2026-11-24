import { Sun } from "lucide-react";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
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
		description:
			"Lights the ground beneath Items. Raise this to make the Board easier to see without brightening Item artwork. Nearby Item lights still add to the ground illumination.",
	},
	{
		key: "items",
		title: "Item ambient",
		description:
			"The baseline light on Item artwork. Keep this low for a darker room where lamps stand out, even when the Board ground has stronger ambient light. Material emission and bloom keep their own settings.",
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
				{ambientSections.map(({ key, title, description }) => {
					const ambient = value[key];
					return (
						<section
							key={key}
							className="grid min-w-0 gap-3"
							data-ui="StudioFormSection"
						>
							<FormSectionDivider
								title={title}
								description={description}
								variant="secondary"
							/>
							<div className="grid grid-cols-2 gap-4">
								<StudioValueField
									label="Color"
									description="White preserves the surface's colors. Warm pink can suggest daylight; blue or purple can suggest night. This color applies only to the surface named above."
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
									description="0 adds no ambient light to this surface; 1 supplies full-strength light. Leave room below the brightness limit if nearby lamps should make a visible difference."
									value={ambient.intensity}
									min={0}
									max={1}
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

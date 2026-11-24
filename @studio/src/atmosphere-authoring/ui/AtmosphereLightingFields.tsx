import { AtmosphereAmbientFields } from "~studio/atmosphere-authoring/ui/AtmosphereAmbientFields";
import { AtmosphereBackgroundFields } from "~studio/atmosphere-authoring/ui/AtmosphereBackgroundFields";
import { AtmosphereFogFields } from "~studio/atmosphere-authoring/ui/AtmosphereFogFields";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";

const boardOcclusionWhite = "#FFFFFF";

const BoardOcclusionField = ({
	color = boardOcclusionWhite,
	onChangeFn,
}: {
	readonly color?: string;
	readonly onChangeFn: (color: string) => void;
}) => (
	<StudioValueField
		label="Board AO"
		field={AtmosphereLightingFrameSchema.shape.boardOcclusionColor}
	>
		<div className="flex min-w-0 items-center gap-2">
			<input
				type="color"
				title="Choose Board AO color"
				value={color}
				className={`${StudioInputClassName} min-w-0 flex-1 cursor-pointer p-1`}
				onChange={(event) => onChangeFn(event.currentTarget.value.toUpperCase())}
			/>
			<StudioClearButton
				data-action="reset board ao to white"
				title="Reset to white"
				disabled={color.toUpperCase() === boardOcclusionWhite}
				onClick={(event) => {
					event.preventDefault();
					onChangeFn(boardOcclusionWhite);
				}}
			/>
		</div>
	</StudioValueField>
);

export const AtmosphereLightingFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type;
	readonly onChangeFn: (frame: AtmosphereLightingFrameSchema.Type) => void;
}) => (
	<div
		className="grid gap-6"
		data-ui="AtmosphereLightingFrame"
	>
		<div className="grid grid-cols-2 gap-4">
			<StudioNumberControl
				label="Brightness limit"
				field={AtmosphereLightingFrameSchema.shape.maxBrightness}
				value={value.maxBrightness}
				step={0.05}
				onChangeFn={(maxBrightness) =>
					onChangeFn({
						...value,
						maxBrightness,
					})
				}
			/>
			<StudioNumberControl
				label="Sun / Moon strength"
				field={BodyShadowSchema.shape.strength}
				required={false}
				value={value.body?.strength ?? Number.NaN}
				step={0.05}
				clearLabel="Turn off the Sun and Moon"
				onClearFn={() =>
					onChangeFn({
						...value,
						body: undefined,
					})
				}
				onChangeFn={(strength) =>
					onChangeFn({
						...value,
						body: {
							strength,
						},
					})
				}
			/>
		</div>
		<div className="grid grid-cols-2 gap-4">
			<StudioNumberControl
				label="Bloom"
				field={AtmosphereLightingFrameSchema.shape.bloom}
				value={value.bloom}
				step={0.05}
				onChangeFn={(bloom) =>
					onChangeFn({
						...value,
						bloom,
					})
				}
			/>
			<StudioNumberControl
				label="Saturation"
				field={AtmosphereLightingFrameSchema.shape.saturation}
				value={value.saturation}
				step={0.05}
				onChangeFn={(saturation) =>
					onChangeFn({
						...value,
						saturation,
					})
				}
			/>
		</div>
		<BoardOcclusionField
			color={value.boardOcclusionColor}
			onChangeFn={(boardOcclusionColor) =>
				onChangeFn({
					...value,
					boardOcclusionColor,
				})
			}
		/>
		<AtmosphereAmbientFields
			value={value}
			onChangeFn={onChangeFn}
		/>
		<AtmosphereBackgroundFields
			value={value.background}
			onChangeFn={(background) =>
				onChangeFn({
					...value,
					background,
				})
			}
		/>
		<AtmosphereFogFields
			value={value.fog}
			onChangeFn={(fog) =>
				onChangeFn({
					...value,
					fog,
				})
			}
		/>
	</div>
);

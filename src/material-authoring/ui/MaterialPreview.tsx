import { ImageOff } from "lucide-react";
import { useMemo, useState, type PropsWithChildren } from "react";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { PointLight } from "~/lighting/type/PointLight";
import { usePreviewMaterial } from "~/material-authoring/ui/usePreviewMaterial";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { ArtworkPreview } from "~/tile-rendering/ui/ArtworkPreview";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Scrollable } from "~/ui/ui/Scrollable";

const lightingOptions = [
	{
		value: "light",
		label: "Test light",
	},
	{
		value: "dark",
		label: "Darkness",
	},
] as const;

/** Preview lighting stays local across tabs; only the Material draft can be saved. */
export const MaterialPreview = ({
	material,
	enabled,
	children,
}: PropsWithChildren<{
	readonly material: MaterialSchema.Type;
	readonly enabled: boolean;
}>) => {
	const [mode, setModeFn] = useState<"light" | "dark">("light");
	const [direction, setDirectionFn] = useState(225);
	const [intensity, setIntensityFn] = useState(3);
	const definition = useMemo(
		() =>
			MaterialSchema.safeParse({
				...material,
				title: material.title || "Preview",
			}),
		[
			material,
		],
	);
	const resolved = usePreviewMaterial(
		enabled && definition.success ? definition.data : undefined,
	);
	const materials = useMemo(
		() =>
			resolved === undefined
				? []
				: [
						resolved,
					],
		[
			resolved,
		],
	);
	const atmosphere = useMemo(
		() =>
			({
				type: "fixed",
				shadowCapacity: 1,
				frame: {
					maxBrightness: 1,
					bloom: 0,
					saturation: 1,
					board: {
						color: "#FFFFFF",
						intensity: mode === "dark" ? 0 : 0.12,
					},
					items: {
						color: "#FFFFFF",
						intensity: mode === "dark" ? 0 : 0.12,
					},
				},
			}) satisfies AtmosphereLightingSchema.Type,
		[
			mode,
		],
	);
	const validLighting =
		Number.isFinite(direction) &&
		direction >= 0 &&
		direction <= 360 &&
		Number.isFinite(intensity) &&
		intensity >= 0 &&
		intensity <= 64;
	const lights = useMemo<readonly PointLight[]>(
		() =>
			mode === "dark" || !validLighting
				? []
				: [
						{
							id: "material-preview-light",
							ownerId: "material-preview-light",
							x: 1.5 + Math.cos((direction * Math.PI) / 180) * 0.75,
							y: 1.5 + Math.sin((direction * Math.PI) / 180) * 0.75,
							color: 0xffffff,
							intensity,
							radius: 5,
							saturation: 1,
							itemTint: {
								color: 0xffffff,
								intensity: 1,
							},
						},
					],
		[
			mode,
			direction,
			intensity,
			validLighting,
		],
	);
	return (
		<div
			className="grid min-h-0 min-w-0 flex-1 gap-8 data-[ui-preview=true]:grid-cols-2"
			{...readDataUiFn({
				dataUi: "MaterialEditor",
				state: {
					preview: enabled,
				},
			})}
		>
			{enabled ? (
				<div
					className="min-h-0 min-w-0 overflow-hidden"
					data-ui="MaterialPreview"
				>
					{resolved !== undefined && (mode === "dark" || validLighting) ? (
						<ArtworkPreview
							materials={materials}
							scale={1}
							atmosphere={atmosphere}
							lights={lights}
						/>
					) : (
						<div
							className="grid size-full place-items-center text-subtle"
							title="Preview unavailable"
						>
							<ImageOff className="size-12" />
						</div>
					)}
				</div>
			) : null}
			<Scrollable
				className="h-full pr-2"
				data-ui="MaterialFields"
			>
				<div className="grid gap-8">
					{enabled ? (
						<div
							className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-end gap-4"
							data-ui="MaterialPreviewLighting"
						>
							<StudioValueField
								label="Preview lighting"
								description="Only affects this preview. Darkness removes both ambient and test light to isolate emission and bloom."
							>
								<StudioSelect
									label="Preview lighting"
									size="control"
									value={mode}
									options={lightingOptions}
									onChangeFn={setModeFn}
								/>
							</StudioValueField>
							<StudioNumberControl
								name="material-preview-direction"
								label="Direction"
								description="Test light angle around the Material: 0° right, 90° below, 180° left, 270° above."
								required={false}
								min={0}
								max={360}
								step={15}
								value={direction}
								disabled={mode === "dark"}
								onChangeFn={setDirectionFn}
							/>
							<StudioNumberControl
								name="material-preview-intensity"
								label="Intensity"
								description="Test light intensity. Does not change the Material or Item Lighting."
								required={false}
								min={0}
								max={64}
								step={0.25}
								value={intensity}
								disabled={mode === "dark"}
								onChangeFn={setIntensityFn}
							/>
						</div>
					) : null}
					{children}
				</div>
			</Scrollable>
		</div>
	);
};

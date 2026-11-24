import { PowerOff } from "lucide-react";
import type { ReactNode } from "react";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { Status } from "~/primitive/ui/Status";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";

const Facts = ({ children }: { readonly children: ReactNode }) => (
	<StudioRootCard dataUi="MaterialSectionFacts">
		<FactList>{children}</FactList>
	</StudioRootCard>
);

const EmissionFacts = ({
	value,
}: {
	readonly value: Pick<
		NonNullable<MaterialSchema.Type["emissive"]>,
		"color" | "intensity" | "bloom"
	>;
}) => (
	<>
		<Fact
			label="Color"
			value={value.color}
		/>
		<Fact
			label="Intensity"
			value={value.intensity}
		/>
		<Fact
			label="Bloom intensity"
			value={value.bloom.intensity}
		/>
		<Fact
			label="Bloom radius"
			value={value.bloom.radius}
		/>
	</>
);

/** Read-only values of one Material section; maps are named here and pictured by `MaterialMapPreviews`. */
export const MaterialSectionFacts = ({
	material,
	section,
}: {
	readonly material: MaterialSchema.Type;
	readonly section: MaterialEditSection;
}) => {
	const project = useStudioProject();
	const label = MaterialSectionOptions.find(({ value }) => value === section)?.label;
	const readArtworkFn = (artworkUid: number | undefined) =>
		artworkUid === undefined
			? "None"
			: (project.resources.find(({ uid }) => uid === artworkUid)?.title ??
				`${artworkUid} · Missing`);
	const disabled = (
		<Status
			dataUi="MaterialChannelDisabled"
			icon={PowerOff}
			size="large"
			variant="flat"
			title={`${label} is disabled`}
			description="Edit the Material to enable this channel."
		/>
	);
	switch (section) {
		case "artwork":
			return (
				<Facts>
					<Fact
						label="Name"
						value={material.title}
					/>
					<Fact
						label="Base Artwork"
						value={readArtworkFn(material.artworkUid)}
					/>
				</Facts>
			);
		case "normal":
			return material.normal === undefined ? (
				disabled
			) : (
				<Facts>
					<Fact
						label="Normal map"
						value={readArtworkFn(material.normal.artworkUid)}
					/>
					<Fact
						label="Strength"
						value={material.normal.strength}
					/>
					<Fact
						label="Influence"
						value={material.normal.influence}
					/>
				</Facts>
			);
		case "translucency":
			return material.translucency === undefined ? (
				disabled
			) : (
				<Facts>
					<Fact
						label="Transmission mask"
						value={readArtworkFn(material.translucency.artworkUid)}
					/>
					<Fact
						label="Thickness map"
						value={readArtworkFn(material.translucency.thicknessArtworkUid)}
					/>
					<Fact
						label="Transmission strength"
						value={material.translucency.strength}
					/>
					<Fact
						label="Thickness attenuation"
						value={material.translucency.density}
					/>
					<Fact
						label="Scatter radius (‰)"
						value={Math.round(material.translucency.radius * 1000)}
					/>
				</Facts>
			);
		case "selfLight":
			return material.selfLight === undefined ? (
				disabled
			) : (
				<Facts>
					<Fact
						label="Item light X (%)"
						value={Math.round(material.selfLight.x * 1000) / 10}
					/>
					<Fact
						label="Item light Y (%)"
						value={Math.round(material.selfLight.y * 1000) / 10}
					/>
					<Fact
						label="Self light strength"
						value={material.selfLight.strength}
					/>
				</Facts>
			);
		case "emissive":
			return material.emissive === undefined ? (
				disabled
			) : (
				<Facts>
					<Fact
						label="Emissive map"
						value={readArtworkFn(material.emissive.artworkUid)}
					/>
					<EmissionFacts value={material.emissive} />
				</Facts>
			);
		case "glow":
			return material.glow === undefined ? (
				disabled
			) : (
				<Facts>
					<Fact
						label="Glow map"
						value={readArtworkFn(material.glow.artworkUid)}
					/>
					<Fact
						label="Glow scale"
						value={material.glow.scale}
					/>
					<Fact
						label="Offset X / Y (%)"
						value={`${material.glow.offset.x} / ${material.glow.offset.y}`}
					/>
					<EmissionFacts value={material.glow} />
				</Facts>
			);
		case "roughness":
		case "metallic":
		case "specular": {
			const value = material[section];
			return value === undefined ? (
				disabled
			) : (
				<Facts>
					<Fact
						label={`${label} map`}
						value={readArtworkFn(value.artworkUid)}
					/>
					<Fact
						label="Factor"
						value={value.factor}
					/>
				</Facts>
			);
		}
		default:
			return section satisfies never;
	}
};

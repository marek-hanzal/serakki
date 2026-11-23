import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";

export const LightingDetail = ({ item }: { readonly item: ItemSchema.Type }) => (
	<StudioRootCard dataUi="StudioItemLightingDetail">
		<FactList>
			<Fact
				label="Contact shadow color"
				value={item.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor}
			/>
			<Fact
				label="Cast shadows"
				value={item.lighting?.shadow === false ? "Off" : "On"}
			/>
			<Fact
				label="Shadow offset X / Y"
				value={`${item.lighting?.shadowOffset.x ?? 0}% / ${item.lighting?.shadowOffset.y ?? 0}%`}
			/>
			<Fact
				label="Light source"
				value={item.lighting?.source === undefined ? "Off" : "On"}
			/>
			{item.lighting?.source === undefined ? null : (
				<>
					<Fact
						label="Color"
						value={item.lighting.source.color}
					/>
					<Fact
						label="Intensity"
						value={item.lighting.source.intensity}
					/>
					<Fact
						label="Falloff"
						value={LightFalloffProfiles[item.lighting.source.falloff].title}
					/>
					<Fact
						label="Radius"
						value={`${item.lighting.source.radius} cells`}
					/>
					<Fact
						label="Nearby Item tint / boost"
						value={`${item.lighting.source.itemTint.color} · ${item.lighting.source.itemTint.strength}`}
					/>
				</>
			)}
		</FactList>
	</StudioRootCard>
);

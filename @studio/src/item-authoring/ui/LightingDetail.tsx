import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~studio/item-authoring/ui/DetailFact";
import { DetailFacts } from "~studio/item-authoring/ui/DetailFacts";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";

export const LightingDetail = ({ item }: { readonly item: ItemSchema.Type }) => (
	<StudioRootCard dataUi="StudioItemLightingDetail">
		<DetailFacts>
			<DetailFact
				label="Contact shadow color"
				value={item.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor}
			/>
			<DetailFact
				label="Cast shadows"
				value={item.lighting?.shadow === false ? "Off" : "On"}
			/>
			<DetailFact
				label="Shadow offset X / Y"
				value={`${item.lighting?.shadowOffset.x ?? 0}% / ${item.lighting?.shadowOffset.y ?? 0}%`}
			/>
			<DetailFact
				label="Light source"
				value={item.lighting?.source === undefined ? "Off" : "On"}
			/>
			{item.lighting?.source === undefined ? null : (
				<>
					<DetailFact
						label="Color"
						value={item.lighting.source.color}
					/>
					<DetailFact
						label="Intensity"
						value={item.lighting.source.intensity}
					/>
					<DetailFact
						label="Falloff"
						value={LightFalloffProfiles[item.lighting.source.falloff].title}
					/>
					<DetailFact
						label="Radius"
						value={`${item.lighting.source.radius} cells`}
					/>
					<DetailFact
						label="Nearby Item tint / boost"
						value={`${item.lighting.source.itemTint.color} · ${item.lighting.source.itemTint.strength}`}
					/>
				</>
			)}
		</DetailFacts>
	</StudioRootCard>
);

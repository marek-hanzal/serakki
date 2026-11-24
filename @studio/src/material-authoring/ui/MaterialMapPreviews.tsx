import { ImageOff } from "lucide-react";
import { match } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";

const MaterialMapPreview = ({ artworkUid }: { readonly artworkUid: number | undefined }) => {
	const url = useResourceUrl(artworkUid, "pack");
	return url === undefined ? (
		<div
			className="grid size-full place-items-center text-subtle"
			title="No map"
		>
			<ImageOff className="size-8" />
		</div>
	) : (
		<MediaImage
			src={url}
			alt=""
			draggable={false}
			className="size-full object-contain"
		/>
	);
};

/** The source maps of one Material section, pictured beside the View's lit result. */
export const MaterialMapPreviews = ({
	material,
	section,
}: {
	readonly material: MaterialSchema.Type;
	readonly section: MaterialEditSection;
}) => {
	const maps = match(section)
		.with("artwork", () => [
			{
				label: "Base Artwork",
				artworkUid: material.artworkUid,
			},
		])
		.with("selfLight", () => [
			{
				label: "Source canvas",
				artworkUid: material.artworkUid,
			},
		])
		.with("translucency", () => [
			{
				label: "Transmission mask",
				artworkUid: material.translucency?.artworkUid,
			},
			{
				label: "Thickness map",
				artworkUid: material.translucency?.thicknessArtworkUid,
			},
		])
		.otherwise((channel) => [
			{
				label: `${MaterialSectionOptions.find(({ value }) => value === channel)?.label} map`,
				artworkUid: material[channel]?.artworkUid,
			},
		]);
	return (
		<div
			className="flex min-h-0 min-w-0 gap-4"
			data-ui="MaterialMapPreviews"
		>
			{maps.map(({ label, artworkUid }) => (
				<div
					key={label}
					className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
				>
					<p className="shrink-0 text-sm text-muted">{label}</p>
					<div className="relative min-h-0 flex-1 [container-type:size]">
						<div className="absolute top-1/2 left-1/2 size-[min(100cqw,100cqh)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl bg-canvas">
							<MaterialMapPreview artworkUid={artworkUid} />
						</div>
					</div>
				</div>
			))}
		</div>
	);
};

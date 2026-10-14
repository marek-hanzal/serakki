import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { DetailFact } from "~/item-authoring/ui/DetailDefinition";
import { useTranslator } from "~/translation/ui/useTranslator";
import { ArtworkTilePreview } from "~/item-authoring/ui/ArtworkTilePreview";
import { EditorArtworkDetailLink } from "~/artwork-authoring/ui/EditorArtworkDetailLink";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";

/** Presents artwork layers in authored composition order. */
export const ArtworkDetail = ({
	item,
	layout = "summary",
}: {
	readonly item: ItemSchema.Type;
	readonly layout?: "summary" | "detail";
}) => {
	const translator = useTranslator();
	const { resources } = useEditorProject();
	return (
		<div
			className="group/artwork flex min-w-0 flex-wrap items-start gap-5 data-[ui-layout=detail]:flex-col data-[ui-layout=detail]:items-center"
			{...readDataUiFn({
				dataUi: "EditorArtworkDetail",
				state: {
					layout,
				},
			})}
		>
			<div
				className="grid min-w-0 gap-4 data-[ui-effect=true]:grid-cols-2 group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:max-w-[80dvh]"
				{...readDataUiFn({
					dataUi: "EditorSavedArtworkPreviews",
					state: {
						effect: item.artwork.effect !== undefined,
					},
				})}
			>
				<figure className="grid min-w-0 justify-items-center gap-2">
					<figcaption className="text-sm font-semibold text-muted">
						{translator.textFn("Item render")}
					</figcaption>
					<ArtworkTilePreview
						className="group-data-[ui-layout=detail]/artwork:aspect-square group-data-[ui-layout=detail]/artwork:size-auto group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:rounded-2xl group-data-[ui-layout=detail]/artwork:border-2 group-data-[ui-layout=detail]/artwork:border-accent"
						resourceUids={item.artwork.default}
						scale={item.artwork.scale}
						effect={item.artwork.effect}
					/>
				</figure>
				{item.artwork.effect === undefined ? null : (
					<figure className="grid min-w-0 justify-items-center gap-2">
						<figcaption className="text-sm font-semibold text-muted">
							{translator.textFn("Effect only")}
						</figcaption>
						<ArtworkTilePreview
							className="group-data-[ui-layout=detail]/artwork:aspect-square group-data-[ui-layout=detail]/artwork:size-auto group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:rounded-2xl"
							resourceUids={[]}
							scale={1}
							effect={item.artwork.effect}
						/>
					</figure>
				)}
			</div>
			<dl
				className="grid min-w-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5 text-left data-[ui-effect=true]:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] group-data-[ui-layout=detail]/artwork:order-first group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:max-w-[80dvh]"
				{...readDataUiFn({
					dataUi: "EditorArtworkFacts",
					state: {
						effect: item.artwork.effect !== undefined,
					},
				})}
			>
				<div className="grid min-w-0 content-start gap-4">
					{item.artwork.default.map((resourceUid, index) => (
						<DetailFact
							key={resourceUid}
							label={translator.textFn(
								index === 0 ? "Base artwork" : "Overlay artwork",
							)}
							value={
								<EditorArtworkDetailLink
									className="font-mono text-sm"
									resourceUid={resourceUid}
								>
									{resources.find(
										(resource) =>
											resource.uid === resourceUid &&
											resource.type === "artwork",
									)?.title ?? resourceUid}
								</EditorArtworkDetailLink>
							}
						/>
					))}
					{item.artwork.effect === undefined ? null : (
						<DetailFact
							label={translator.textFn("Effect artwork")}
							value={
								<EditorArtworkDetailLink
									className="font-mono text-sm"
									resourceUid={item.artwork.effect.artworkUid}
								>
									{resources.find(
										(resource) =>
											resource.uid === item.artwork.effect?.artworkUid &&
											resource.type === "artwork",
									)?.title ?? item.artwork.effect.artworkUid}
								</EditorArtworkDetailLink>
							}
						/>
					)}
				</div>
				{item.artwork.effect === undefined ? null : (
					<div className="grid min-w-0 content-start gap-4">
						<DetailFact
							label={translator.textFn("Tint")}
							value={
								<span className="flex items-center gap-2 font-mono text-sm">
									<span
										className="size-4 rounded border border-control-border"
										style={{
											backgroundColor: item.artwork.effect.color,
										}}
									/>
									{item.artwork.effect.color}
								</span>
							}
						/>
						<DetailFact
							label={translator.textFn("Blend")}
							value={
								item.artwork.effect.blend === "screen"
									? translator.textFn("Screen (light)")
									: translator.textFn("Multiply (shadow)")
							}
						/>
						<DetailFact
							label={translator.textFn("Intensity")}
							value={item.artwork.effect.intensity}
						/>
					</div>
				)}
				<div className="grid min-w-0 content-start gap-4">
					<DetailFact
						label={translator.textFn("Base tile scale")}
						value={item.artwork.scale}
					/>
					{item.artwork.effect === undefined ? null : (
						<DetailFact
							label={translator.textFn("Effect tile scale")}
							value={item.artwork.effect.scale}
						/>
					)}
				</div>
				{item.artwork.effect === undefined ? null : (
					<div className="grid min-w-0 content-start gap-4">
						<DetailFact
							label={translator.textFn("Offset X (%)")}
							value={`${item.artwork.effect.offsetX} %`}
						/>
						<DetailFact
							label={translator.textFn("Offset Y (%)")}
							value={`${item.artwork.effect.offsetY} %`}
						/>
					</div>
				)}
			</dl>
		</div>
	);
};

import type { Exit } from "effect";
import { ImageOff, LoaderCircle } from "lucide-react";
import { useContext, useEffect, useState, type PropsWithChildren } from "react";
import { match } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ItemDetailArtworkContext } from "~/item-detail/context/ItemDetailArtworkContext";
import type { createItemDetailArtworkFx } from "~/item-detail/fx/createItemDetailArtworkFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { readArtworkMaterialKeyFn } from "~/artwork-material/fn/readArtworkMaterialKeyFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ItemArtwork } from "~/primitive/ui/ItemArtwork";
import type { IdSchema } from "~/game-value/schema/IdSchema";

const ArtworkStatus = ({
	className,
	failed,
	children,
}: PropsWithChildren<{
	readonly className: string;
	readonly failed: boolean;
}>) => (
	<span
		className={`relative isolate block shrink-0 ${className}`}
		{...readDataUiFn({
			dataUi: "ItemDetailArtwork",
			state: {
				failed,
			},
		})}
	>
		{children}
	</span>
);

/** Material pixels are shared by definition; each React reader owns only its publication. */
export const ItemDetailArtwork = ({
	itemUid,
	material,
	className,
}: {
	readonly itemUid: IdSchema.Type;
	readonly material?: ArtworkMaterial;
	readonly className: string;
}) => {
	const owner = useContext(ItemDetailArtworkContext);
	const materialKey = material === undefined ? undefined : readArtworkMaterialKeyFn(material);
	const [result, setResultFn] = useState<{
		readonly owner: createItemDetailArtworkFx.Owner;
		readonly itemUid: IdSchema.Type;
		readonly materialKey?: string;
		readonly exit: Exit.Exit<MediaUrl, unknown>;
	}>();
	useEffect(() => {
		if (owner === null || owner === undefined) return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(owner.readFx(itemUid, material), {
			signal: controller.signal,
		}).then((exit) => {
			if (!controller.signal.aborted)
				setResultFn({
					owner,
					itemUid,
					materialKey,
					exit,
				});
		});
		return () => controller.abort();
	}, [
		owner,
		itemUid,
		// Runtime values can change every commit; only complete pixel identity starts another read.
		materialKey,
	]);
	if (owner === undefined) throw new Error("Item Detail artwork provider is missing.");
	const current =
		result !== undefined &&
		result.owner === owner &&
		result.itemUid === itemUid &&
		result.materialKey === materialKey
			? result.exit
			: undefined;
	return match(current)
		.with(
			{
				_tag: "Success",
			},
			({ value }) => (
				<ItemArtwork
					className={className}
					sourceUrl={value}
				/>
			),
		)
		.with(
			{
				_tag: "Failure",
			},
			() => (
				<ArtworkStatus
					className={className}
					failed={true}
				>
					<ImageOff className="absolute inset-0 m-auto size-5 text-subtle" />
				</ArtworkStatus>
			),
		)
		.with(undefined, () => (
			<ArtworkStatus
				className={className}
				failed={false}
			>
				<LoaderCircle className="absolute inset-0 m-auto size-5 animate-spin text-subtle" />
			</ArtworkStatus>
		))
		.exhaustive();
};

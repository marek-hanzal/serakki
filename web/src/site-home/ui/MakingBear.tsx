import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";
import { create } from "motion/react-m";
import { useBearArtworkController } from "~web/site-home/ui/useBearArtworkController";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";

const MotionArtworkImage = create(ArtworkImage);

/** A successful cure blends out scroll-driven corruption for this document visit. */
export function MakingBear({ healed }: { readonly healed: boolean }) {
	const { hostRef, corruptedOpacity, normalOpacity, markLoadedFn } = useBearArtworkController({
		healed,
	});
	return (
		<div
			ref={hostRef}
			className="drop-shadow-[-16px_18px_22px_color-mix(in_srgb,var(--color-media)_50.196%,transparent)] absolute right-[-80px] top-[-240px] w-[350px] h-[350px] z-[1] pointer-events-none rotate-[8deg]"
			data-ui="MakingBear"
		>
			<MotionArtworkImage
				className="absolute inset-0 size-full object-contain"
				src={readWebsiteImageSourceFn("animal")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
				decoding="async"
				style={{
					opacity: normalOpacity,
				}}
			/>
			<MotionArtworkImage
				className="absolute inset-0 size-full object-contain"
				src={readWebsiteImageSourceFn("animal-corrupted")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
				decoding="async"
				style={{
					opacity: corruptedOpacity,
				}}
				onReadyFn={markLoadedFn}
			/>
		</div>
	);
}

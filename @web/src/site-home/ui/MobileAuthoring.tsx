import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";

export function MobileAuthoring() {
	return (
		<section
			className="m-0 pt-[32px] px-[24px] pb-[28px] shadow-scene relative isolate bg-paper text-ink rounded-[52px_0_0_18px]"
			id="mobile-studio"
			data-ui="MobileAuthoring"
		>
			<h2 className="leading-[1.08] text-balance relative z-[1] text-[clamp(34px,9.5vw,48px)]">
				<span data-nosnippet="">
					Your world.<em className="block text-accent-paper">Your weird rules.</em>
				</span>
			</h2>
			<p className="mt-5 mb-0 text-[18px] text-muted-paper">
				{homeProductFacts.studio.context}
			</p>
			<figure
				className="my-6"
				data-ui="MobileStudioPreview"
			>
				<ArtworkImage
					className="w-full h-auto rounded-media border border-border-paper"
					src={readWebsiteImageSourceFn("mobile-studio-preview")}
					width="1280"
					height="820"
					loading="lazy"
					alt="Studio’s real item collection and authoring tools."
				/>
				<figcaption className="pt-3 text-[15px] text-muted-paper">
					The actual Studio. On a computer, try it live on this page.
				</figcaption>
			</figure>
			<div className="grid gap-[22px]">
				<article className="border-t-[2px] border-t-border-accent pt-[16px]">
					<h3 className="text-[23px] mb-[8px]">Invent it.</h3>
					<p className="text-[17px] text-muted-paper m-0 leading-[1.6]">
						{homeProductFacts.studio.invent}
					</p>
				</article>
				<article className="border-t-[2px] border-t-border-accent pt-[16px]">
					<h3 className="text-[23px] mb-[8px]">Play it.</h3>
					<p className="text-[17px] text-muted-paper m-0 leading-[1.6]">
						{homeProductFacts.studio.play}
					</p>
				</article>
				<article className="border-t-[2px] border-t-border-accent pt-[16px]">
					<h3 className="text-[23px] mb-[8px]">Pass it on.</h3>
					<p className="text-[17px] text-muted-paper m-0 leading-[1.6]">
						{homeProductFacts.studio.share}
					</p>
				</article>
			</div>
			<div className="mt-7 border-t border-border-paper pt-6">
				<h3 className="text-[23px]">{homeProductFacts.outlook.title}</h3>
				<p className="mb-0 text-[16px] text-muted-paper">
					{homeProductFacts.outlook.description}
				</p>
			</div>
		</section>
	);
}

import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { homeProductFacts } from "../config/homeProductFacts";
import { Coins, Gift } from "lucide-react";

/** Present Mini's gift and Serakki's paid access as two explicit, separate offers. */
export function OnlineInvitation() {
	return (
		<section
			className="w-[1120px] mt-[20px] mb-[120px] scroll-mt-[48px] max-[1280px]:w-[calc(100%_-_40px)] max-[1280px]:mt-[60px] max-[1280px]:mb-[80px] mx-auto"
			id="online"
			data-ui="OnlineInvitation"
		>
			<div className="grid grid-cols-[minmax(0,_1fr)_380px] items-center gap-[70px] max-[1280px]:grid-cols-1 max-[1280px]:gap-[20px]">
				<div>
					<h2 className="mt-0 mx-0 mb-[28px] text-[64px] max-[1280px]:text-[clamp(34px,9.5vw,48px)] max-[1280px]:leading-[1.08] max-[1280px]:text-balance">
						A story to explore.
						<br />
						<em className="inline-block">An economy to build.</em>
					</h2>
				</div>
				<ArtworkImage
					className="w-[380px] h-[380px] object-contain max-[1280px]:size-[270px] max-[1280px]:mx-auto drop-shadow-[0_20px_40px_var(--color-media)]"
					src={readWebsiteImageSourceFn("world-food-market")}
					width="1254"
					height="1254"
					loading="lazy"
					alt="A market stall filled with fresh produce and bread."
				/>
			</div>
			<div
				className="mt-[40px] grid grid-cols-2 gap-[28px] max-[1280px]:mt-[28px] max-[1280px]:grid-cols-1 max-[1280px]:gap-[20px]"
				data-ui="GameComparison"
			>
				{Object.values(homeProductFacts.comparison).map((product) => {
					const OfferIcon = product.edition === "mini" ? Gift : Coins;
					const closing =
						product.edition === "mini" ? product.assurance : product.outlook;
					return (
						<article
							key={product.edition}
							className="flex min-w-0 flex-col rounded-[32px_12px_32px_12px] border border-border-dark bg-panel/65 px-[36px] pt-[32px] pb-[28px] shadow-[0_24px_48px_-32px_var(--color-media)] max-[1280px]:rounded-[24px_10px_24px_10px] max-[1280px]:px-[24px] max-[1280px]:pt-[26px] max-[1280px]:pb-[24px]"
							data-ui="GameOffer"
							data-ui-edition={product.edition}
						>
							<h3 className="m-0 font-display text-[52px] leading-[1.1] font-bold tracking-[-0.055em] text-paper max-[1280px]:text-[40px]">
								Serakki
								{product.edition === "mini" ? (
									<em className="ml-[0.18em] text-accent">Mini.</em>
								) : (
									<span className="text-accent">.</span>
								)}
							</h3>
							<p className="mt-[20px] mb-[12px] text-[24px] leading-[1.3] font-semibold tracking-[-0.025em] text-paper max-[1280px]:mt-[16px] max-[1280px]:text-[22px]">
								{product.pitch}
							</p>
							<p className="m-0 min-h-[108px] text-[17px] leading-[1.65] text-muted max-[1280px]:min-h-0 max-[1280px]:text-[16px]">
								{product.description}
							</p>
							<dl className="mt-[24px] mb-[28px] grid gap-[16px]">
								<div className="grid grid-cols-[70px_minmax(0,1fr)] items-baseline gap-[16px] border-t border-border-dark pt-[16px] max-[1280px]:grid-cols-[58px_minmax(0,1fr)] max-[1280px]:gap-[12px]">
									<dt className="text-[14px] text-muted">Play</dt>
									<dd className="m-0 text-[17px] leading-[1.5] font-semibold text-paper max-[1280px]:text-[16px]">
										{product.play}
									</dd>
								</div>
								<div className="grid grid-cols-[70px_minmax(0,1fr)] items-baseline gap-[16px] border-t border-border-dark pt-[16px] max-[1280px]:grid-cols-[58px_minmax(0,1fr)] max-[1280px]:gap-[12px]">
									<dt className="text-[14px] text-muted">Included</dt>
									<dd className="m-0 text-[17px] leading-[1.5] font-semibold text-paper max-[1280px]:text-[16px]">
										{product.included}
									</dd>
								</div>
							</dl>
							<div className="flex items-start gap-[14px] border-t border-border-dark pt-[22px]">
								<OfferIcon className="mt-0.5 size-[26px] shrink-0 text-accent" />
								<div>
									<p className="m-0 text-[20px] leading-[1.3] font-bold text-accent">
										{product.offer}
									</p>
									<p className="mt-[7px] mb-0 text-[14px] leading-[1.55] text-muted">
										{product.terms}
									</p>
								</div>
							</div>
							<div className="mt-[24px] border-t border-border-dark pt-[22px]">
								<h4 className="m-0 text-[24px] leading-[1.25] font-bold tracking-[-0.035em] text-accent">
									{closing.title}
								</h4>
								<p className="mt-[10px] mb-0 text-[15px] leading-[1.65] text-muted">
									{closing.description}
								</p>
							</div>
						</article>
					);
				})}
			</div>
		</section>
	);
}

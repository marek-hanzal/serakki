import { homeProductFacts } from "../constant/homeProductFacts";
import { Coins, Gift } from "lucide-react";
import { Link } from "@tanstack/react-router";

/** The short comparison explains today's two offers; future worlds belong to the Studio story. */
export function OnlineInvitation() {
	return (
		<section
			className="w-[1120px] mt-[70px] mb-[80px] scroll-mt-[48px] mx-auto max-[1280px]:w-[calc(100%_-_48px)] max-[1280px]:my-[48px]"
			id="online"
			data-ui="OnlineInvitation"
		>
			<h2 className="text-[64px] mb-[32px] max-[1280px]:text-[clamp(34px,9.5vw,48px)]">
				{homeProductFacts.autonomy.introduction}
				<br />
				<em>Two ways to play.</em>
			</h2>
			<div
				className="grid grid-cols-2 gap-[28px] max-[1280px]:grid-cols-1 max-[1280px]:gap-[20px]"
				data-ui="GameComparison"
			>
				{Object.values(homeProductFacts.comparison).map((product) => {
					const OfferIcon = product.edition === "mini" ? Gift : Coins;
					return (
						<article
							key={product.edition}
							className="flex min-w-0 flex-col rounded-[32px_12px_32px_12px] border border-border-dark bg-panel px-[32px] py-[28px] max-[1280px]:px-[24px]"
							data-ui="GameOffer"
							data-ui-edition={product.edition}
						>
							<h3 className="m-0 font-display text-[48px] leading-[1.1] font-bold tracking-[-0.055em] text-paper max-[1280px]:text-[clamp(32px,9.5vw,38px)]">
								Serakki
								{product.edition === "mini" ? (
									<em className="ml-[0.18em]">Mini.</em>
								) : (
									<span className="text-accent">.</span>
								)}
							</h3>
							<p className="mt-[20px] mb-[12px] text-[23px] leading-[1.3] font-semibold text-paper max-[1280px]:text-[21px]">
								{product.pitch}
							</p>
							<p className="m-0 text-[18px] leading-[1.65] text-panel-text">
								{product.description}
							</p>
							<p className="mt-[20px] mb-[24px] text-[18px] font-semibold text-paper">
								{product.included}
							</p>
							<div className="mt-auto flex min-h-[112px] gap-[14px] border-t border-border-dark pt-[20px] max-[1280px]:min-h-0">
								<OfferIcon className="mt-0.5 size-[26px] shrink-0 text-accent" />
								<div>
									<p className="m-0 text-[21px] leading-[1.3] font-bold text-accent">
										{product.offer}
									</p>
									<p className="mt-[7px] mb-0 text-[17px] leading-[1.6] text-panel-text">
										{product.terms}
									</p>
								</div>
							</div>
						</article>
					);
				})}
			</div>
			<p className="mt-[24px] mb-0 text-[17px] leading-[1.6] text-panel-text">
				{homeProductFacts.hosting.included}
			</p>
			<p className="mt-[12px] mb-0 text-[17px] leading-[1.6] text-panel-text">
				{homeProductFacts.hosting.availability}{" "}
				<Link
					to="/legal/terms"
					className="text-accent underline"
				>
					Read the Terms of Service
				</Link>
				.
			</p>
		</section>
	);
}

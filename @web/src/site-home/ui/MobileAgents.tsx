import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";

export function MobileAgents() {
	return (
		<section
			className="pt-[8px] px-[32px] pb-[58px]"
			id="mobile-agents"
			data-ui="MobileAgents"
		>
			<div className="mb-[36px] flex items-center gap-[12px]">
				<span className="h-px min-w-0 flex-1 bg-linear-to-r from-transparent to-accent/45" />
				<p className="m-0 shrink-0 text-[22px] font-medium italic text-accent">
					{homeProductFacts.agents.interlude}
				</p>
				<span className="h-px min-w-0 flex-1 bg-linear-to-l from-transparent to-accent/45" />
			</div>
			<h2 className="text-[clamp(34px,9.5vw,48px)] leading-[1.08] text-balance">
				{homeProductFacts.agents.title}
				<em className="block text-right mt-[8px]">
					<span data-nosnippet="">{homeProductFacts.agents.tagline}</span>
				</em>
			</h2>
			<p className="mt-5 text-[18px] text-paper">{homeProductFacts.agents.context}</p>
			<div className="mt-[32px]">
				<span className="block mb-[14px] text-[14px] leading-[1.4] font-semibold tracking-[0.08em] text-accent">
					01 / Create
				</span>
				<h3 className="text-[25px] mb-[14px]">
					Your idea.
					<br />A world with rules.
				</h3>
				<p className="text-paper text-[18px] m-0 leading-[1.6]">
					{homeProductFacts.agents.create}
				</p>
			</div>
			<div className="mobile-engine-scene relative w-[min(88%,_280px)] mt-[28px] mb-[36px] isolate aspect-square mx-auto">
				<ArtworkImage
					src={readWebsiteImageSourceFn("agent-gear")}
					width="640"
					height="640"
					loading="lazy"
					alt=""
					className="object-contain w-full h-full"
				/>
			</div>
			<div className="text-center">
				<span className="block mb-[14px] text-[14px] leading-[1.4] font-semibold tracking-[0.08em] text-accent">
					02 / Your agent plays
				</span>
				<a
					className="flex justify-center items-center gap-[14px] mb-[14px]"
					href={homeProductFacts.agents.example.href}
				>
					<img
						src={`${import.meta.env.BASE_URL}media/agents/openai-blossom-white.svg`}
						width="36"
						height="36"
						loading="lazy"
						alt=""
					/>
					<h3 className="m-0 text-[32px]">{homeProductFacts.agents.example.label}</h3>
				</a>
				<p className="text-paper text-[18px] m-0 leading-[1.6]">
					{homeProductFacts.agents.play}
				</p>
			</div>
			<div className="text-center mt-[36px]">
				<span className="block mb-[14px] text-[14px] leading-[1.4] font-semibold tracking-[0.08em] text-accent">
					03 / Inspect
				</span>
				<h3 className="text-[25px] mb-[14px]">See it. Make it better.</h3>
				<p className="text-paper text-[18px] m-0 leading-[1.6]">
					{homeProductFacts.agents.inspect}
				</p>
			</div>
		</section>
	);
}

import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";

export function AgentInvitation() {
	return (
		<section
			className="relative isolate z-[1] pt-[24px] px-0 pb-[85px] text-paper"
			id="agents"
			data-ui="AgentInvitation"
		>
			<div className="mx-auto mb-[64px] flex w-[1120px] items-center gap-[24px]">
				<span className="h-px min-w-0 flex-1 bg-linear-to-r from-transparent to-accent/45" />
				<p className="m-0 shrink-0 text-[28px] font-medium italic text-accent">
					{homeProductFacts.agents.interlude}
				</p>
				<span className="h-px min-w-0 flex-1 bg-linear-to-l from-transparent to-accent/45" />
			</div>
			<div className="relative z-[1] w-[1120px] min-h-[139px] grid grid-cols-[560px_1fr] gap-x-[48px] content-start m-auto">
				<h2 className="contents text-[64px]">
					<span className="col-[1] row-[1]">{homeProductFacts.agents.title}</span>
					<em className="col-[2] row-[1_/_3] justify-self-end mt-[36px] whitespace-nowrap">
						<span data-nosnippet="">{homeProductFacts.agents.tagline}</span>
					</em>
				</h2>
				<p className="col-[1] row-[2] mt-[8px] mx-0 mb-0 text-[19px] leading-[1.6] text-panel-text">
					{homeProductFacts.agents.context}
				</p>
			</div>
			<div className="relative z-[1] w-[1120px] mt-[20px] mb-0 grid grid-cols-[330px_380px_330px] grid-rows-[410px_auto] gap-x-[40px] items-center mx-auto">
				<svg
					className="absolute inset-0 w-[1120px] h-[570px] pointer-events-none stroke-portal-glow [stroke-width:1.5] opacity-[0.32]"
					viewBox="0 0 1120 570"
					fill="none"
				>
					<path d="M305 245 H395 M725 245 H815 M560 345 V405" />
					<circle
						cx="560"
						cy="245"
						r="165"
						className="[stroke-dasharray:3_9]"
					/>
					<path d="M380 237 L395 245 L380 253 M800 237 L815 245 L800 253 M552 390 L560 405 L568 390" />
				</svg>
				<div className="col-[2] row-[1] relative w-[380px] h-[380px] pointer-events-none">
					<ArtworkImage
						className="drop-shadow-[0_30px_25px_color-mix(in_srgb,var(--color-media)_53.333%,transparent)] object-contain rotate-[-8deg] w-full h-full"
						src={readWebsiteImageSourceFn("agent-gear")}
						width="1254"
						height="1254"
						loading="lazy"
						alt=""
					/>
				</div>
				<div className="contents">
					<article className="relative col-[1] row-[1] pr-[25px]">
						<span className="block text-[15px] leading-[1.4] font-semibold tracking-[0.08em] text-accent mb-[16px]">
							01 / Create
						</span>
						<h3 className="text-[30px] font-medium">
							Your idea.
							<br />A world with rules.
						</h3>
						<p className="text-[20px] leading-[1.55] text-paper m-0">
							{homeProductFacts.agents.create}
						</p>
					</article>
					<article className="relative col-[3] row-[1] self-start mt-[185px] text-center pl-[25px]">
						<span className="block text-[15px] leading-[1.4] font-semibold tracking-[0.08em] text-accent mb-[16px]">
							02 / Your agent plays
						</span>
						<a
							className="flex items-center justify-center gap-[14px] mb-[16px]"
							href={homeProductFacts.agents.example.href}
						>
							<img
								src={`${import.meta.env.BASE_URL}media/agents/openai-blossom-white.svg`}
								width="48"
								height="48"
								loading="lazy"
								alt=""
								className="block drop-shadow-[0_0_30px_color-mix(in_srgb,var(--color-workshop-glow)_25.098%,transparent)]"
							/>
							<h3 className="font-medium m-0 text-[36px]">
								{homeProductFacts.agents.example.label}
							</h3>
						</a>
						<p className="text-[20px] leading-[1.55] text-paper m-0">
							{homeProductFacts.agents.play}
						</p>
					</article>
					<article className="relative col-[2] row-[2] text-center pt-[15px]">
						<span className="block text-[15px] leading-[1.4] font-semibold tracking-[0.08em] text-accent mb-[16px]">
							03 / Inspect
						</span>
						<h3 className="text-[30px] font-medium">See it. Make it better.</h3>
						<p className="text-[20px] leading-[1.55] text-paper m-0">
							{homeProductFacts.agents.inspect}
						</p>
					</article>
				</div>
			</div>
		</section>
	);
}

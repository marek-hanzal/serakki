import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

export function AgentInvitation() {
	return (
		<section
			className="home-agents"
			id="agents"
			data-ui="AgentInvitation"
		>
			<div className="agent-introduction">
				<h2>
					<span>{homeProductFacts.agents.title}</span>
					<em>
						<span data-nosnippet="">Let it play.</span>
					</em>
				</h2>
				<p className="agent-context">{homeProductFacts.agents.context}</p>
			</div>
			<div className="agent-workbench">
				<svg
					className="agent-transmission"
					viewBox="0 0 1120 570"
					fill="none"
				>
					<path d="M305 245 H395 M725 245 H815 M560 345 V405" />
					<circle
						cx="560"
						cy="245"
						r="165"
					/>
					<path d="M380 237 L395 245 L380 253 M800 237 L815 245 L800 253 M552 390 L560 405 L568 390" />
				</svg>
				<div className="agent-mechanism">
					<ArtworkImage
						className="agent-gear"
						src={readWebsiteImageSourceFn("agent-gear")}
						width="1254"
						height="1254"
						loading="lazy"
						alt=""
					/>
				</div>
				<div className="agent-stages">
					<article className="agent-step agent-rules">
						<span className="agent-stage">01 / Create</span>
						<h3>
							Your idea.
							<br />A world with rules.
						</h3>
						<p>{homeProductFacts.agents.create}</p>
					</article>
					<article className="agent-step agent-partner">
						<span className="agent-stage">02 / Your agent plays</span>
						<a
							className="agent-chatgpt"
							href="https://chatgpt.com/"
						>
							<img
								src={`${import.meta.env.BASE_URL}media/agents/openai-blossom-white.svg`}
								width="48"
								height="48"
								loading="lazy"
								alt=""
							/>
							<h3>ChatGPT</h3>
						</a>
						<p>{homeProductFacts.agents.play}</p>
					</article>
					<article className="agent-step agent-observation">
						<span className="agent-stage">03 / Inspect</span>
						<h3>See it. Make it better.</h3>
						<p>{homeProductFacts.agents.inspect}</p>
					</article>
				</div>
			</div>
		</section>
	);
}

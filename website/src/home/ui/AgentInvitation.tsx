import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";

export function AgentInvitation() {
	return (
		<section
			className="home-agents"
			id="agents"
			data-ui="AgentInvitation"
		>
			<div className="agent-introduction">
				<h2>
					Make it together.
					<br />
					<em>Let it play.</em>
				</h2>
			</div>

			<div className="agent-workbench">
				<article className="agent-rules">
					<ArtworkImage
						className="agent-quill"
						src={readWebsiteImageSourceFn("agent-quill")}
						width="1254"
						height="1254"
						loading="lazy"
						alt=""
					/>
					<span className="agent-stage">01 / Create</span>
					<h3>
						An idea on paper.
						<br />A world with rules.
					</h3>
					<p>
						Use MCP inside the Editor. Make items, recipes and whole boards with ChatGPT
						or another compatible agent.
					</p>
				</article>

				<svg
					className="agent-exchange"
					viewBox="0 0 1120 690"
					fill="none"
				>
					<defs>
						<marker
							id="agent-arrowhead"
							viewBox="0 0 30 30"
							refX="26"
							refY="15"
							markerWidth="30"
							markerHeight="30"
							markerUnits="userSpaceOnUse"
							orient="auto"
						>
							<path d="M4 4 L26 15 L4 26" />
						</marker>
					</defs>
					<path
						id="agent-idea-path"
						d="M430 155 C540 45 670 55 760 130"
						markerEnd="url(#agent-arrowhead)"
					/>
					<text dy="-16">
						<textPath
							href="#agent-idea-path"
							startOffset="50%"
							textAnchor="middle"
						>
							Your wild idea.
						</textPath>
					</text>
					<path
						d="M790 440 C710 555 535 570 435 355"
						markerEnd="url(#agent-arrowhead)"
					/>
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

				<div className="agent-partner">
					<a
						className="agent-chatgpt"
						href="https://chatgpt.com/"
					>
						<img
							src="/media/agents/openai-blossom-white.svg"
							width="185"
							height="185"
							loading="lazy"
							alt=""
						/>
						<span className="agent-stage">02 / Play</span>
						ChatGPT
					</a>
					<p>Move items. Run production. Play what you’re making together.</p>
				</div>
				<article className="agent-observation">
					<span className="agent-stage">03 / Inspect</span>
					<h3>See it. Make it better.</h3>
					<p>Read the state. Inspect the Board. Change the rules.</p>
				</article>
			</div>
		</section>
	);
}

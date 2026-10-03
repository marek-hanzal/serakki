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
				<div>
					<p className="agent-eyebrow">The Editor has an accomplice.</p>
					<h2>
						Make it together.
						<br />
						<em>Let it play.</em>
					</h2>
				</div>
				<p className="agent-lead">
					Your agent can create a game, play it and see what happened. Then make it
					better.
				</p>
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
						A wild idea.
						<br />
						Actual rules.
					</h3>
					<p>
						Items, recipes, whole boards. Build with your agent, or let it take the
						first pass.
					</p>
				</article>

				<svg
					className="agent-exchange"
					viewBox="0 0 1120 480"
					fill="none"
				>
					<path d="M430 155 C540 45 670 55 760 130 M735 110 L760 130 L732 138" />
					<path d="M770 315 C655 425 540 425 445 325 M449 355 L445 325 L475 330" />
				</svg>
				<p className="agent-your-turn">Your wild idea.</p>
				<p className="agent-another-pass">A better one, together.</p>

				<div className="agent-partner">
					<a
						className="agent-chatgpt"
						href="https://chatgpt.com/"
					>
						<img
							src="/media/agents/openai-blossom-white.svg"
							width="240"
							height="240"
							loading="lazy"
							alt=""
						/>
						ChatGPT
					</a>
					<p>Or your favourite MCP-compatible agent.</p>
				</div>
			</div>

			<div className="agent-capabilities">
				<article>
					<span className="agent-stage">02 / Play</span>
					<h3>It gets to play, too.</h3>
					<p>Move items. Run production. Play the game you’re making together.</p>
				</article>
				<article>
					<span className="agent-stage">03 / Look again</span>
					<h3>A second pair of eyes.</h3>
					<p>
						Read the state. Capture the Board. See what happened. Then change the rules.
					</p>
				</article>
			</div>

			<div className="agent-connection">
				<span className="agent-stage">Built into the Editor · MCP</span>
			</div>
		</section>
	);
}

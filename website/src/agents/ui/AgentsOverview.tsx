export function AgentsOverview({ heading: Heading = "h2" }: { readonly heading?: "h1" | "h2" }) {
	return (
		<section
			data-ui="AgentsOverview"
			className="agents"
			id="agents"
		>
			<div className="wrap agent-layout">
				<div>
					<span className="section-number">02 / BRING YOUR AGENT</span>
					<Heading>
						A second pair of hands.
						<br />
						<em>Possibly no hands at all.</em>
					</Heading>
					<figure className="agent-mark">
						<a href="https://chatgpt.com/">
							<img
								src="/media/agents/openai-blossom-white.svg"
								width="144"
								height="144"
								loading="lazy"
								alt="OpenAI"
							/>
						</a>
						<figcaption>
							<strong>ChatGPT</strong>
							<span>by OpenAI</span>
						</figcaption>
					</figure>
				</div>
				<div className="agent-copy">
					<p>
						Working with an agent is part of making games in Serakki. Connect the Editor
						to ChatGPT in your browser through its remote MCP connection, then work
						together on your own game or scenario.
					</p>
					<p>
						Describe an idea, ask for a new recipe, or work out what should happen when
						two unlikely things meet. Your agent can read and change the actual project:
						create items, edit recipes, arrange starting layouts, keep notes, and check
						how everything connects. Try the result on the Editor’s board and keep
						shaping it together.
					</p>
					<p>
						You don’t have to start with a blank canvas. Import a Serakki game package,
						including the bundled game, and use its artwork as a starting point for your
						own world. Familiar buildings and creatures can take on new roles in a story
						of your making.
					</p>
					<p>
						You decide what belongs in that world. ChatGPT, or another compatible agent,
						helps you build it. Playing it is how you find out whether the idea works.
					</p>
				</div>
			</div>
		</section>
	);
}

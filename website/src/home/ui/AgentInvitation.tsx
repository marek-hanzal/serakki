export function AgentInvitation() {
	return (
		<div
			className="authoring-agent"
			id="agents"
		>
			<a
				className="authoring-agent-mark"
				href="https://chatgpt.com/"
			>
				<img
					src="/media/agents/openai-blossom-white.svg"
					width="80"
					height="80"
					loading="lazy"
					alt="ChatGPT by OpenAI"
				/>
			</a>
			<p>
				What if you had a second pair of hands? Connect ChatGPT through the Editor’s MCP
				connection. Describe an idea, build it together, then see what it actually does.{" "}
				<a
					className="text-link"
					href="/agents/"
				>
					Bring your agent ↗
				</a>
			</p>
		</div>
	);
}

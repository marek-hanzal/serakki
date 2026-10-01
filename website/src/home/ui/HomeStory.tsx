interface Story {
	readonly title: string;
	readonly emphasis: string;
	readonly description: string;
	readonly link?: {
		readonly href: string;
		readonly label: string;
	};
}
const stories = {
	curiosity: {
		title: "One small idea.",
		emphasis: "Then another.",
		description:
			"Some things work just as you\u2019d expect. Some take imagination. And sometimes your brilliant idea leaves a mess on the scissors.",
	},
	making: {
		title: "What if an idea",
		emphasis: "got a day job?",
		description:
			"Trees become timber. Plans become workshops. One useful thing makes the next one possible. Before you know it, your world has a rhythm of its own.",
	},
	authoring: {
		title: "What if the world",
		emphasis: "worked your way?",
		description:
			"Change what happens when things meet. Invent a creature, a recipe, a wonderfully unreasonable economy. The full game includes the Editor \u2014 the same world is yours to play with, pull apart and make into something new.",
		link: {
			href: "/editor/",
			label: "Make your own kind of world \u2197",
		},
	},
	arrival: {
		title: "Serakki Mini",
		emphasis: "is available.",
		description:
			"Start with a taste of Serakki in a compact sandbox, then try a world someone else dreamed up. Mini is a free standalone player for Serakki and community games. The full game brings the original Serakki Experience and the Editor to create your own.",
		link: {
			href: "/game/#editions",
			label: "Discover Mini and the full game \u2197",
		},
	},
} satisfies Record<string, Story>;
export function HomeStory({ story }: { readonly story: keyof typeof stories }) {
	const content: Story = stories[story];
	return (
		<>
			<h2>
				{content.title}
				<br />
				<em>{content.emphasis}</em>
			</h2>
			<p>{content.description}</p>
			{content.link && (
				<a
					className="text-link"
					href={content.link.href}
				>
					{content.link.label}
				</a>
			)}
		</>
	);
}

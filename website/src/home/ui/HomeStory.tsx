import type { ReactNode } from "react";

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
			"Change what happens when things meet. Invent a creature, a recipe, a wonderfully unreasonable economy. The Editor comes with Serakki \u2014 the same world is yours to play with, pull apart and make into something new.",
		link: {
			href: "/editor/",
			label: "Make your own kind of world \u2197",
		},
	},
	arrival: {
		title: "What if you",
		emphasis: "stayed a while?",
		description:
			"No rush. Play offline, keep your progress, pick up where you left off. Serakki is free to play during the playtest, ahead of Steam Early Access.",
	},
} satisfies Record<string, Story>;
export function HomeStory({
	story,
	children,
}: {
	readonly story: keyof typeof stories;
	readonly children?: ReactNode;
}) {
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
			{children}
		</>
	);
}

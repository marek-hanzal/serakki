import type { TutorialPage } from "~/game-onboarding/type/TutorialPage";

/**
 * Ordered tutorial pages. Example Space UIDs bind `project/serakki-tutorial`: renaming a Space
 * changes no binding, but replacing a bound Space with a new UID requires updating this list.
 * Pair and portal examples show their current Space's pack-translated title and description
 * as heading and copy; the production example shows only its Board.
 */
export const TutorialPages: readonly [TutorialPage, ...TutorialPage[]] = [
	{
		title: "Things have a lot to say.",
		step: "1 of 3 · Interaction",
		intro: [
			"Drag one thing onto another and see what happens.",
			"Some things have a mind of their own and move by themselves.",
		],
		layout: "pair",
		examples: [
			{
				spaceUids: [
					501,
				],
			},
			{
				spaceUids: [
					504,
				],
			},
		],
	},
	{
		title: "Try making something.",
		step: "2 of 3 · Production",
		intro: [
			"Click the camp and start making a campfire in its detail panel. The wood and stone are waiting in the play area.",
		],
		layout: "production",
		example: {
			spaceUids: [
				505,
			],
		},
	},
	{
		title: "It doesn't end at the campfire.",
		step: "3 of 3 · Portals",
		intro: [
			"Portals connect different places.",
			"Click this one, then use the other to come back.",
		],
		layout: "portal",
		example: {
			spaceUids: [
				506,
				507,
			],
		},
		note: [
			"Go exploring. Other places keep moving at the same pace.",
			"The whole world pauses when you pause the game.",
			"Day and night carry on as usual, wherever you are.",
		],
	},
];

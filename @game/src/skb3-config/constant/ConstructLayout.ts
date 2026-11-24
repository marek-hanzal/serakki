// long-file: 329 lines; one Construct layout describes all nested record positions for both directions.
import type { Layout } from "~/skb3-config/type/Layout";

const recordFn = (...fields: Layout.Field[]): Layout => ({
	kind: "record",
	fields,
});
const listFn = (element?: Layout): Layout => ({
	kind: "list",
	element,
});

const uid = recordFn("uid");
const selector = recordFn("type", "itemUid", "groupUid");
const query = recordFn(
	[
		"selector",
		selector,
	],
	"distance",
);
const space = recordFn("type", "spaceUid", "owner");
const range = recordFn("min", "max");
const artwork = recordFn("materialUid", [
	"alternatives",
	listFn(recordFn("conditionUid", "materialUid")),
]);
const rule: Layout = {
	kind: "variant",
	common: [
		"not",
		"hasHint",
	],
	cases: {
		group: [
			"uid",
			"operator",
			[
				"children",
				listFn(() => rule),
			],
		],
		"has-counter": [
			"counterUid",
		],
		counter: [
			"counterUid",
			"min",
			"max",
			"minInclusive",
			"maxInclusive",
		],
		time: [
			"min",
			"max",
		],
		range: [
			[
				"query",
				query,
			],
			"min",
			"max",
		],
		pattern: [
			[
				"cells",
				listFn(
					recordFn("dx", "dy", [
						"expect",
						selector,
					]),
				),
			],
		],
		"in-space": [
			"spaceUid",
		],
		"atmosphere-phase": [
			[
				"space",
				space,
			],
			"atmosphereUid",
			"phaseUid",
		],
	},
};
const effect: Layout = {
	kind: "variant",
	common: [
		"available",
	],
	cases: {
		counter: [
			"counterUid",
			"delta",
		],
		"counter-transfer": [
			"counterUid",
		],
		time: [
			"timeOfDayMs",
		],
		atmosphere: [
			"atmosphereUid",
			"durationMs",
		],
		playlist: [
			"playlistUid",
		],
		remove: [],
		replace: [
			"itemUid",
		],
		space: [
			[
				"space",
				space,
			],
		],
		"space-reset": [
			"spaceUid",
			"targetSpaceUid",
		],
		move: [
			[
				"target",
				selector,
			],
		],
		order: [
			"productionUid",
			[
				"target",
				recordFn("type", "itemUid", "distance"),
			],
		],
		item: [
			"subject",
			"placement",
			[
				"target",
				recordFn("type", "spaceUid", "x", "y"),
			],
			[
				"destination",
				space,
			],
			"itemUid",
			[
				"quantity",
				range,
			],
		],
	},
};
const effects = listFn(effect);
const rolls = listFn(
	recordFn("chance", [
		"outcome",
		effects,
	]),
);
const planFields: readonly Layout.Field[] = [
	"type",
	"available",
	"weight",
	[
		"outcome",
		effects,
	],
	[
		"roll",
		rolls,
	],
	[
		"sets",
		listFn(() => plan),
	],
];
const plan = recordFn(...planFields);
const recipe = recordFn(
	"uid",
	"runtimeMs",
	"available",
	"runWhile",
	"visible",
	"ui",
	[
		"input",
		listFn(
			recordFn("type", "quantity", [
				"query",
				query,
			]),
		),
	],
	[
		"outcome",
		plan,
	],
);

/** Construct's exact field order. The native domain compilers unpack these positions. */
export const ConstructLayout: Layout = recordFn(
	[
		"counters",
		listFn(uid),
	],
	[
		"groups",
		listFn(uid),
	],
	[
		"atmospheres",
		listFn(
			recordFn("uid", [
				"lighting",
				recordFn([
					"phases",
					listFn(recordFn("uid", "timeOfDayMs")),
				]),
			]),
		),
	],
	[
		"music",
		recordFn(
			[
				"playlists",
				{
					kind: "keys",
				},
			],
			"defaultPlaylistUid",
		),
	],
	[
		"items",
		{
			kind: "entries",
			value: recordFn(
				"uid",
				"ui",
				"trigger",
				[
					"artwork",
					artwork,
				],
				[
					"groups",
					listFn(),
				],
				[
					"counters",
					listFn(recordFn("uid", "initial", "min", "max")),
				],
				[
					"conditions",
					listFn(
						recordFn("uid", [
							"root",
							rule,
						]),
					),
				],
				[
					"production",
					recordFn([
						"lines",
						listFn(recipe),
					]),
				],
				[
					"interval",
					listFn(recordFn("uid", "intervalMs", ...planFields)),
				],
				[
					"interactions",
					listFn(
						recordFn(
							"uid",
							"on",
							[
								"selector",
								selector,
							],
							[
								"dragged",
								plan,
							],
							[
								"receiver",
								plan,
							],
						),
					),
				],
			),
		},
	],
	[
		"spaces",
		listFn(
			recordFn(
				"uid",
				"width",
				"height",
				[
					"mask",
					listFn(recordFn("x", "y")),
				],
				"atmosphereUid",
				[
					"board",
					listFn(recordFn("x", "y", "itemUid")),
				],
			),
		),
	],
	[
		"start",
		recordFn("timeOfDayMs", "currentSpaceUid", [
			"initialSpaceUids",
			listFn(),
		]),
	],
);

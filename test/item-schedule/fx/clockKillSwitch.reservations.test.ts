import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";

const base = (uid: string) => ({
	uid,
	progress: "default",
	title: uid,
	description: uid,
	artwork: {
		scale: 1,
		materialUid: `artwork:${uid}`,
	},
});
const configFn = (terminalLine: "absent" | "blocked" | "retained") =>
	GameConfigSchema.parse({
		...constantConditions,
		materials: [
			"owner",
			"tool",
			"unavailable",
		].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
		},
		meta: {
			id: "kill-switch-reservation",
			title: "Kill switch reservation",
			board: {
				width: 1,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "start",
				title: "Start",
				width: 1,
				height: 1,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "start",
			initialSpaceUids: [
				"start",
			],
		},
		items: {
			owner: {
				...base("owner"),
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 100,
				},
				terminationMode: "kill-switch",
				lines: [
					...(terminalLine === "absent"
						? []
						: [
								{
									...constantLineConditions,
									uid: "exit",
									title: "Exit",
									trigger: "item-termination",
									terminationCause: "expired" as const,
									runtimeMs: 300,

									input:
										terminalLine === "blocked"
											? [
													{
														type: "materials",
														mode: "consume",
														quantity: {
															min: 1,
															max: 1,
														},
														query: {
															distance: "far",
															selector: {
																type: "item",
																itemUid: "unavailable",
															},
														},
													},
												]
											: [],
								},
							]),
					{
						...constantLineConditions,
						uid: "work",
						title: "Work",
						runtimeMs: 1000,

						input: [
							{
								type: "materials",
								mode: "reserve",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "tool",
									},
								},
								quantity: {
									min: 1,
									max: 1,
								},
							},
						],
					},
				],
			},
			tool: base("tool"),
			unavailable: base("unavailable"),
		},
	});
const runFn = (terminalLine: "absent" | "blocked" | "retained") => {
	const config = configFn(terminalLine);
	return Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* validateGameConfigFx({
					config,
					provenance: {
						items: {},
					},
				})).filter((d) => d.severity === "error"),
			).toEqual([]);
			yield* spawnItemFx({
				id: "owner",
				itemUid: "owner",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "start",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			const tool = yield* createRuntimeItemFx({
				id: "reserved-tool",
				item: config.items.tool,
				location: {
					scope: "input",
					ownerItemId: "owner",
					lineUid: "work",
					inputIndex: 0,
				},
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: [
							...runtime.items,
							tool,
						],
					},
				] as const),
			);
			yield* enqueueLineFx({
				ownerItemId: "owner",
				lineUid: "work",
			});
			expect(
				(yield* checkRuntimeFx({
					runtime: yield* readRuntimeFx(),
				})).issues,
			).toEqual([]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const transition = yield* (yield* RuntimeStoreFx).read;
			expect(
				(yield* checkRuntimeFx({
					runtime: transition.runtime,
				})).issues,
			).toEqual([]);
			return transition;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
};

it.each([
	"absent",
	"blocked",
] as const)(
	"frees the dying owner cell before returns when terminal work is %s",
	(terminalLine) => {
		const { runtime, events } = runFn(terminalLine);
		expect(runtime.jobs).toEqual([]);
		expect(runtime.jobQueue).toEqual([]);
		expect(runtime.items).toMatchObject([
			{
				id: "reserved-tool",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "start",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		]);
		expect(events.filter((event) => event.type === "job:aborted")).toHaveLength(1);
		expect(events.filter((event) => event.type === "item:expired")).toHaveLength(1);
		expect(events.some((event) => event.type === "item:discarded")).toBe(false);
	},
);

it("does not borrow the owner cell when accepted terminal work still occupies it", () => {
	const { runtime, events } = runFn("retained");
	expect(runtime.items).toMatchObject([
		{
			id: "owner",
		},
	]);
	expect(runtime.jobs).toMatchObject([
		{
			ownerItemId: "owner",
			lineUid: "exit",
			remainingMs: 300,
		},
	]);
	expect(events.filter((event) => event.type === "job:aborted")).toHaveLength(1);
	expect(events.filter((event) => event.type === "item:discarded")).toEqual([
		expect.objectContaining({
			source: "reservation",
			reason: "board:full",
		}),
	]);
});

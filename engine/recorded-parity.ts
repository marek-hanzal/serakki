import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Cause, Effect, Exit, Result } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { readEngineErrorCodeFn } from "~/engine-worker/fn/readEngineErrorCodeFn";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { inspectParityEngineFx } from "./parity-engines";
import {
	OutcomeFixtureSchema,
	runOutcomeTracesFx,
	startFn,
	advanceFn,
	stepFn,
	itemFn,
	referenceFn,
	addOutcomeLineFn,
	wireFn,
	type OutcomeTrace,
	type TraceStep,
} from "./outcome-parity";

const ack = stepFn({
	op: "game.acknowledgeEntry",
	payload: {},
});
const directFn = (sourceItemId: number, targetItemId: number): TraceStep =>
	stepFn((runtime) => ({
		op: "internal.applyReceive",
		payload: {
			sourceItemId,
			targetItemId,
			sourceRevision: itemFn(runtime, sourceItemId).revision,
			targetRevision: itemFn(runtime, targetItemId).revision,
		},
	}));

/** Byte traces compare exact domain values and independently captured complete checkpoints. */
export const runRecordedParityFx = Effect.fn("runRecordedParityFx")(function* (
	input: unknown,
	movementInput: unknown,
	bindings: readonly ParityBinding[],
) {
	const traces: OutcomeTrace[] = [];
	const fixture = OutcomeFixtureSchema.parse(input);
	let firstHold:
		| {
				itemId: number;
				holdId: number;
		  }
		| undefined;
	traces.push({
		name: "restored-paid-work-exact-hold-ownership-and-direct-results",
		fixture,
		steps: [
			ack,
			ack,
			stepFn(startFn(2, 12)),
			stepFn(startFn(2, 11), "JobOwnerBusyError"),
			stepFn((runtime) => {
				const job = runtime.jobs.find(({ ownerItemId }) => ownerItemId === 2);
				assert.ok(job);
				return {
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: 2,
						jobId: job.id,
					},
				};
			}),
			stepFn({
				op: "production.cancelJob",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: 2,
					jobId: 4000000000,
				},
			}),
			{
				command: (runtime) => ({
					op: "interaction.hold",
					payload: referenceFn(runtime, 2),
				}),
				checkFn: (value) => {
					assert.ok(
						isMatching(
							{
								itemId: P.number,
								holdId: P.number,
							},
							value,
						),
					);
					firstHold = {
						itemId: value.itemId,
						holdId: value.holdId,
					};
				},
			},
			stepFn((runtime) => ({
				op: "interaction.hold",
				payload: referenceFn(runtime, 2),
			})),
			stepFn(startFn(2, 12), "ItemHeldError"),
			stepFn((runtime) => {
				const source = itemFn(runtime, 2);
				return {
					op: "interaction.drop",
					payload: {
						kind: "semantic",
						itemHoldId: source.itemHoldId,
						source: referenceFn(runtime, 2),
						target: {
							kind: "slot",
							location: source.location,
							occupant: {
								itemId: 2,
								itemUid: 6,
							},
						},
					},
				};
			}),
			stepFn(() => {
				assert.ok(firstHold);
				return {
					op: "interaction.release",
					payload: firstHold,
				};
			}),
			stepFn((runtime) => ({
				op: "interaction.hold",
				payload: referenceFn(runtime, 2),
			})),
			stepFn(() => {
				assert.ok(firstHold);
				return {
					op: "interaction.release",
					payload: firstHold,
				};
			}),
			stepFn((runtime) => {
				const item = itemFn(runtime, 2);
				assert.ok(item.itemHoldId);
				return {
					op: "interaction.release",
					payload: {
						itemId: 2,
						holdId: item.itemHoldId,
					},
				};
			}),
			stepFn(advanceFn(1)),
			ack,
		],
	});
	const fresh = OutcomeFixtureSchema.parse(input);
	fresh.config.spaces[0]!.board = [
		{
			itemUid: 6,
			x: 0,
			y: 0,
		},
	];
	traces.push({
		name: "fresh-start-ordered-identities-and-repeat-start-refusal",
		fixture: fresh,
		fresh: true,
		steps: [
			stepFn({
				op: "game.start",
				payload: {},
			}),
			stepFn(
				{
					op: "game.start",
					payload: {},
				},
				"RuntimeNotEmptyError",
			),
			ack,
			ack,
		],
	});
	traces.push({
		name: "inner-action-start-unavailable-is-typed-error",
		fixture,
		steps: [
			stepFn(
				(runtime) => ({
					op: "item.activate",
					payload: {
						origin: {
							kind: "tool",
						},
						item: referenceFn(runtime, 2),
					},
				}),
				"ActionLineUnavailableError",
			),
			ack,
		],
	});
	const action = OutcomeFixtureSchema.parse(input);
	const sole = action.config.items[6];
	assert.ok(sole?.production?.lines[2]);
	sole.production.lines = [
		sole.production.lines[2],
	];
	traces.push({
		name: "inner-action-start-pays-exact-job-without-ui-activation-wrapper",
		fixture: action,
		steps: [
			stepFn((runtime) => ({
				op: "item.activate",
				payload: {
					origin: {
						kind: "tool",
					},
					item: referenceFn(runtime, 2),
				},
			})),
			stepFn(
				(runtime) => ({
					op: "item.activate",
					payload: {
						origin: {
							kind: "tool",
						},
						item: referenceFn(runtime, 2),
					},
				}),
				"JobOwnerBusyError",
			),
			stepFn(advanceFn(1)),
			ack,
		],
	});
	traces.push({
		name: "cheat-spawn-exact-direct-portable-item-result",
		fixture,
		steps: [
			stepFn({
				op: "session.preferences",
				payload: {
					simpleMode: false,
					cheats: true,
				},
			}),
			stepFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: 17,
					origin: {
						space: 1,
						position: {
							x: 3,
							y: 0,
						},
					},
				},
			}),
			stepFn((runtime) => {
				const item = runtime.items.find(({ itemUid }) => itemUid === 17);
				assert.ok(item);
				return {
					op: "cheat.removeItem",
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId: item.id,
							revision: item.revision,
						},
					},
				};
			}),
			ack,
		],
	});
	traces.push({
		name: "cheat-remove-exact-captured-terminal-item-result",
		fixture,
		steps: [
			stepFn({
				op: "session.preferences",
				payload: {
					simpleMode: false,
					cheats: true,
				},
			}),
			stepFn((runtime) => ({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "tool",
					},
					item: {
						itemId: 2,
						revision: itemFn(runtime, 2).revision,
					},
				},
			})),
			ack,
		],
	});
	const relocated = OutcomeFixtureSchema.parse(movementInput);
	traces.push({
		name: "exact-studio-relocation-keeps-paid-work-and-owned-subtree",
		fixture: relocated,
		steps: [
			stepFn({
				op: "studio.relocateItem",
				payload: {
					itemId: 5,
					location: {
						space: 2,
						position: {
							x: 2,
							y: 0,
						},
					},
				},
			}),
			stepFn(advanceFn(1)),
			ack,
		],
	});
	for (const [name, source, target, errorTag] of [
		[
			"same-item",
			13,
			13,
			"InteractionSameItemError",
		],
		[
			"missing-rule",
			13,
			9,
			"InteractionRuleNotFoundError",
		],
		[
			"cross-space",
			13,
			15,
			undefined,
		],
	] as const) {
		const f = OutcomeFixtureSchema.parse(movementInput);
		f.checkpoint.state.items.find(({ id }) => id === 13)!.counters![1]!.value = 1;
		if (name === "missing-rule") {
			delete f.config.items[14]!.interactions;
			delete f.config.items[19]!.interactions;
		}
		const step = directFn(source, target);
		traces.push({
			name: `direct-interaction-admission-${name}`,
			fixture: f,
			steps: [
				{
					...step,
					errorTag,
				},
				...(name === "same-item"
					? [
							stepFn(
								{
									op: "internal.applyReceive",
									payload: {
										sourceItemId: 4000000000,
										targetItemId: 4000000000,
										sourceRevision: 4000000001,
										targetRevision: 4000000001,
									},
								},
								errorTag,
							),
						]
					: []),
				ack,
			],
		});
	}
	for (const stale of [
		"source",
		"target",
	] as const) {
		traces.push({
			name: `direct-stale-${stale}-revision-before-rule`,
			fixture: OutcomeFixtureSchema.parse(movementInput),
			steps: [
				stepFn(
					(runtime) => ({
						op: "internal.applyReceive",
						payload: {
							sourceItemId: 13,
							targetItemId: 9,
							sourceRevision:
								stale === "source" ? 4000000000 : itemFn(runtime, 13).revision,
							targetRevision:
								stale === "target" ? 4000000000 : itemFn(runtime, 9).revision,
						},
					}),
					"RevisionConflictError",
				),
				ack,
			],
		});
	}
	const permitted = OutcomeFixtureSchema.parse(movementInput);
	permitted.checkpoint.state.items.find(({ id }) => id === 13)!.counters![1]!.value = 1;
	traces.push({
		name: "selected-contact-branch-exact-before-after-values",
		fixture: permitted,
		steps: [
			directFn(13, 9),
			ack,
		],
	});
	const blocked = OutcomeFixtureSchema.parse(movementInput);
	traces.push({
		name: "selected-unavailable-interaction-carries-first-hint-provenance",
		fixture: blocked,
		steps: [
			{
				...directFn(13, 9),
				errorTag: "InteractionUnavailableError",
			},
			ack,
		],
	});
	const hinted = OutcomeFixtureSchema.parse(movementInput);
	const hintedOwner = hinted.config.items[14];
	assert.ok(hintedOwner?.conditions[0]);
	hintedOwner.conditions[0].root = ConditionSchema.parse({
		uid: 2000,
		title: "Hinted absence",
		root: {
			type: "group",
			uid: 2001,
			title: "Or",
			operator: "or",
			children: [
				{
					type: "counter",
					counterUid: 5,
					min: 0,
				},
				{
					type: "counter",
					counterUid: 6,
					min: 0,
					hint: "Later hinted missing Counter",
				},
			],
		},
	}).root;
	traces.push({
		name: "author-first-relevant-hinted-missing-counter-witness",
		fixture: hinted,
		steps: [
			{
				...directFn(13, 9),
				errorTag: "InteractionUnavailableError",
			},
			ack,
		],
	});
	const negated = OutcomeFixtureSchema.parse(movementInput);
	const negatedOwner = negated.config.items[14];
	assert.ok(negatedOwner?.interactions?.[0]);
	negatedOwner.conditions.push(
		ConditionSchema.parse({
			uid: 2000,
			title: "Negated receiver",
			root: {
				type: "counter",
				counterUid: 3,
				min: 0,
				not: true,
				hint: "Receiver deciding hint",
			},
		}),
	);
	negatedOwner.interactions[0].dragged = {
		type: "sequence",
		outcome: [
			{
				type: "counter",
				counterUid: 2,
				delta: 1,
			},
		],
	};
	negatedOwner.interactions[0].receiver = {
		type: "sequence",
		available: 2000,
		outcome: [],
	};
	traces.push({
		name: "target-negated-hint-preflight-before-dragged-effects",
		fixture: negated,
		steps: [
			{
				...directFn(13, 9),
				errorTag: "InteractionUnavailableError",
			},
			ack,
		],
	});
	for (const kind of [
		"order",
		"spawn",
		"self",
	] as const) {
		const f = OutcomeFixtureSchema.parse(movementInput);
		const mover = f.config.items[14];
		assert.ok(mover?.interactions?.[0]);
		const branch = mover.interactions[0];
		branch.dragged = match(kind)
			.with("order", () => ({
				type: "sequence" as const,
				outcome: [
					{
						type: "order" as const,
						target: {
							type: "query" as const,
							itemUid: 21,
							distance: "any" as const,
						},
						productionUid: 22,
					},
				],
			}))
			.with("spawn", () => ({
				type: "sequence" as const,
				outcome: [
					{
						type: "item" as const,
						subject: "item" as const,
						itemUid: 23,
						quantity: {
							min: 64,
							max: 64,
						},
						placement: "drop" as const,
					},
				],
			}))
			.with("self", () => ({
				type: "sequence" as const,
				outcome: [
					{
						type: "item" as const,
						subject: "self" as const,
						destination: "previous" as const,
						placement: "drop" as const,
					},
				],
			}))
			.exhaustive();
		if (kind === "self") {
			const row = f.config.spaces.find(({ uid }) => uid === 12);
			assert.ok(row);
			row.width = 1;
			row.height = 1;
			const item = f.checkpoint.state.items.find(({ id }) => id === 7);
			assert.ok(item);
			item.location.position = {
				x: 0,
				y: 0,
			};
		}
		traces.push({
			name: `interaction-block-wire-${kind}`,
			fixture: f,
			steps: [
				{
					...directFn(13, 9),
					errorTag: match(kind)
						.with("order", () => "OrderUnavailableError")
						.with("spawn", () => "PlacementUnavailableError")
						.with("self", () => "DropDestinationUnavailableError")
						.exhaustive(),
				},
				ack,
			],
		});
	}
	const late = OutcomeFixtureSchema.parse(movementInput);
	const branch = late.config.items[14]?.interactions?.[0];
	assert.ok(branch);
	branch.dragged = {
		type: "sequence",
		outcome: [
			{
				type: "counter",
				counterUid: 2,
				delta: 1,
			},
		],
	};
	branch.receiver = {
		type: "sequence",
		outcome: [
			{
				type: "item",
				subject: "item",
				itemUid: 23,
				quantity: {
					min: 64,
					max: 64,
				},
				placement: "drop",
			},
		],
	};
	traces.push({
		name: "late-second-branch-block-discards-first-counter-and-releases-owned-hold",
		fixture: late,
		steps: [
			stepFn((runtime) => ({
				op: "interaction.hold",
				payload: referenceFn(runtime, 13),
			})),
			{
				command: (runtime) => {
					const source = itemFn(runtime, 13),
						target = itemFn(runtime, 9);
					return {
						op: "interaction.drop",
						payload: {
							kind: "semantic",
							itemHoldId: source.itemHoldId,
							source: referenceFn(runtime, 13),
							target: {
								kind: "slot",
								location: target.location,
								occupant: {
									itemId: 9,
									itemUid: target.itemUid,
								},
							},
						},
					};
				},
				checkFn: (_value, checkpoint) => {
					const source = checkpoint.state.items.find(({ id }) => id === 13);
					assert.ok(source);
					assert.equal(source.counters?.[2]?.value, 0);
					assert.equal(source.itemHoldId, undefined);
				},
			},
			ack,
		],
	});
	traces.push({
		name: "late-direct-branch-error-rolls-back-entire-world",
		fixture: late,
		steps: [
			{
				...directFn(13, 9),
				errorTag: "PlacementUnavailableError",
				checkErrorFn: (checkpoint, previous) => {
					assert.deepEqual(checkpoint.state, previous.state);
					assert.deepEqual(checkpoint.random, previous.random);
				},
			},
			ack,
		],
	});
	const inside = OutcomeFixtureSchema.parse(movementInput);
	const parcel = inside.config.items[23];
	assert.ok(parcel?.interactions?.[0]);
	parcel.interactions[0].dragged = {
		type: "sequence",
		outcome: [
			{
				type: "item",
				subject: "self",
				placement: "drop",
				destination: {
					type: "inventory",
					spaceUid: 12,
					owner: "interaction-target",
				},
			},
			{
				type: "counter",
				counterUid: 6,
				delta: 1,
			},
		],
	};
	inside.checkpoint.state.items.push({
		id: 18,
		revision: 19,
		itemUid: 23,
		location: {
			space: 1,
			position: {
				x: 0,
				y: 0,
			},
		},
		counters: {
			5: {
				value: 1,
				min: 0,
				max: 1,
			},
			6: {
				value: 0,
				min: 0,
				max: 100,
			},
		},
	});
	inside.checkpoint.identityCursor = 19;
	traces.push({
		name: "self-drop-captured-interaction-target-room-and-live-self",
		fixture: inside,
		steps: [
			directFn(18, 9),
			ack,
		],
	});
	const same = OutcomeFixtureSchema.parse(input);
	const definition = same.config.items[6];
	assert.ok(definition);
	definition.interval = [
		{
			uid: 1000,
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: 1,
					delta: 1,
				},
			],
		},
	];
	const clock = same.checkpoint.state.items.find(({ id }) => id === 2);
	assert.ok(clock);
	clock.schedule = {
		1000: {
			remainingMs: 100,
		},
	};
	traces.push({
		name: "held-identity-clocks-and-paid-completion",
		fixture: same,
		steps: [
			stepFn(startFn(2, 12)),
			stepFn((runtime) => ({
				op: "interaction.hold",
				payload: referenceFn(runtime, 2),
			})),
			stepFn(advanceFn(2)),
			stepFn((runtime) => {
				const item = itemFn(runtime, 2);
				assert.ok(item.itemHoldId);
				return {
					op: "interaction.release",
					payload: {
						itemId: 2,
						holdId: item.itemHoldId,
					},
				};
			}),
			stepFn(advanceFn(1)),
		],
	});
	// Accepted child refusals keep the shared stream, while a rejected whole write restores RNG.
	traces.push(...readRandomTracesFn(input));
	const invalidPlaylist = OutcomeFixtureSchema.parse(input);
	addOutcomeLineFn(invalidPlaylist, 6, 1000, [
		{
			type: "counter",
			counterUid: 1,
			delta: 0.1,
		},
		{
			type: "playlist",
			playlistUid: 4000000000,
		},
	]);
	traces.push({
		name: "late-final-admission-rejection-keeps-paid-predecessor",
		fixture: invalidPlaylist,
		steps: [
			stepFn(startFn(2, 1000)),
			{
				...stepFn(advanceFn(1), "RuntimeInvalidError"),
				checkErrorFn: (checkpoint, previous) => {
					assert.deepEqual(checkpoint.state, previous.state);
					assert.deepEqual(checkpoint.random, previous.random);
					assert.ok(checkpoint.identityCursor > previous.identityCursor);
				},
			},
			ack,
		],
	});
	const results = yield* runOutcomeTracesFx(traces, bindings);
	const admission = yield* runAdmissionFx(input, bindings);
	return {
		...results,
		admission: admission.rows,
		admissionFailures: admission.failures,
	};
});

/** World-stream cases own draw-free endpoints, accepted child blocks and outer rollback. */
const readRandomTracesFn = (input: unknown): OutcomeTrace[] => {
	const traces: OutcomeTrace[] = [];
	for (const failure of [
		false,
		true,
	]) {
		const f = OutcomeFixtureSchema.parse(input);
		const item = f.config.items[6];
		assert.ok(item);
		addOutcomeLineFn(f, 6, 1000, []);
		const line = item.production?.lines.at(-1);
		assert.ok(line);
		line.outcome = {
			type: "roll",
			roll: [
				{
					chance: 0.5,
					outcome: [
						{
							type: "item",
							subject: "item",
							itemUid: 16,
							quantity: {
								min: failure ? 1 : 64,
								max: failure ? 1 : 64,
							},
							placement: "drop",
						},
					],
				},
			],
		};
		if (failure) {
			const sweeper = f.config.items[13];
			assert.ok(sweeper);
			sweeper.interval = [
				{
					uid: 1001,
					intervalMs: 100,
					available: 4000000000,
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: 900,
						},
					],
				},
			];
			const owner = f.checkpoint.state.items.find(({ id }) => id === 6);
			assert.ok(owner);
			owner.schedule = {
				1001: {
					remainingMs: 100,
				},
			};
		}
		traces.push({
			name: failure
				? "whole-tick-failure-restores-world-rng-but-keeps-issued-cursor"
				: "expected-paid-output-block-consumes-shared-rng",
			fixture: f,
			steps: [
				stepFn(startFn(2, 1000)),
				{
					...stepFn(advanceFn(1), failure ? "ConditionEvaluationError" : undefined),
					...(failure
						? {
								checkErrorFn: (checkpoint, previous) => {
									assert.deepEqual(checkpoint.state, previous.state);
									assert.deepEqual(checkpoint.random, previous.random);
									assert.equal(checkpoint.sequence, previous.sequence);
									assert.ok(
										checkpoint.identityCursor > previous.identityCursor,
										"Rejected Tick must retain actual newborn ID/revision burns",
									);
								},
							}
						: {
								checkFn: (_value, checkpoint, previous) =>
									assert.notDeepEqual(checkpoint.random, previous.random),
							}),
				},
				ack,
			],
		});
	}
	for (const chance of [
		0,
		1,
		0.5,
	]) {
		const f = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(f, 6, 1000, []);
		const line = f.config.items[6]?.production?.lines.at(-1);
		assert.ok(line);
		line.outcome = {
			type: "roll",
			roll: [
				{
					chance,
					outcome: [
						{
							type: "counter",
							counterUid: 1,
							delta: 1,
						},
					],
				},
			],
		};
		traces.push({
			name: `global-rng-chance-${chance}`,
			fixture: f,
			steps: [
				stepFn(startFn(2, 1000)),
				{
					command: advanceFn(1),
					checkFn: (_value, checkpoint, previous) => {
						if (chance === 0.5) assert.notDeepEqual(checkpoint.random, previous.random);
						else assert.deepEqual(checkpoint.random, previous.random);
					},
				},
				ack,
			],
		});
	}
	for (const eligible of [
		0,
		1,
		2,
	]) {
		const f = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(f, 6, 1000, []);
		const item = f.config.items[6];
		assert.ok(item);
		item.conditions.push(
			ConditionSchema.parse({
				uid: 1001,
				title: "False",
				root: {
					type: "counter",
					counterUid: 1,
					min: 999,
				},
			}),
		);
		const line = item.production?.lines.at(-1);
		assert.ok(line);
		line.outcome = {
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					weight: 1,
					...(eligible === 0
						? {
								available: 1001,
							}
						: {}),
					outcome: [
						{
							type: "time",
							time: 900,
						},
					],
				},
				{
					type: "sequence",
					weight: 3,
					...(eligible < 2
						? {
								available: 1001,
							}
						: {}),
					outcome: [
						{
							type: "time",
							time: 1000,
						},
					],
				},
			],
		};
		traces.push({
			name: `global-rng-weighted-${eligible}-eligible`,
			fixture: f,
			steps: [
				stepFn(startFn(2, 1000)),
				{
					command: advanceFn(1),
					checkFn: (_value, checkpoint, previous) => {
						if (eligible === 2) assert.notDeepEqual(checkpoint.random, previous.random);
						else assert.deepEqual(checkpoint.random, previous.random);
					},
				},
				ack,
			],
		});
	}
	for (const randomQuantity of [
		false,
		true,
	]) {
		const f = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(f, 6, 1000, [
			{
				type: "item",
				subject: "item",
				itemUid: 16,
				quantity: {
					min: 1,
					max: randomQuantity ? 2 : 1,
				},
				placement: "drop",
			},
		]);
		traces.push({
			name: randomQuantity
				? "global-rng-inclusive-quantity-range"
				: "global-rng-singleton-quantity-no-draw",
			fixture: f,
			steps: [
				stepFn(startFn(2, 1000)),
				{
					command: advanceFn(1),
					checkFn: (_value, checkpoint, previous) => {
						if (randomQuantity) assert.notDeepEqual(checkpoint.random, previous.random);
						else assert.deepEqual(checkpoint.random, previous.random);
					},
				},
				ack,
			],
		});
	}
	return traces;
};

/** Shape and semantic admission feed the same raw numeric checkpoint to both C++ hosts. */
const runAdmissionFx = Effect.fn("runNumericAdmissionParityFx")(function* (
	input: unknown,
	bindings: readonly ParityBinding[],
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const config = prepareGameConfigFn(fixture.config);
	const rows = [];
	const failures: {
		name: string;
		detail: string;
	}[] = [];
	const cases: {
		name: string;
		accepted: boolean;
		change: (checkpoint: CheckpointSchema.Type) => unknown;
	}[] = [];
	for (const [name, counter, accepted] of [
		[
			"bounded",
			{
				value: 4,
				min: 0,
				max: 10,
			},
			true,
		],
		[
			"omitted-min",
			{
				value: 4,
				max: 10,
			},
			true,
		],
		[
			"omitted-max",
			{
				value: 4,
				min: 0,
			},
			true,
		],
		[
			"null-min",
			{
				value: 4,
				min: null,
				max: 10,
			},
			false,
		],
		[
			"null-max",
			{
				value: 4,
				min: 0,
				max: null,
			},
			false,
		],
		[
			"missing-bounds",
			{
				value: 4,
			},
			false,
		],
		[
			"inverted-bounds",
			{
				value: 4,
				min: 10,
				max: 0,
			},
			false,
		],
		[
			"outside-bounds",
			{
				value: -1,
				min: 0,
				max: 5,
			},
			false,
		],
		[
			"normalized-intrinsics",
			{
				value: 4.001,
				min: 4.004,
				max: 4.003,
			},
			true,
		],
	] as const) {
		cases.push({
			name: `counter-${name}`,
			accepted,
			change: (checkpoint) => {
				return {
					...checkpoint,
					state: {
						...checkpoint.state,
						items: checkpoint.state.items.map((item, index) =>
							index === 0
								? {
										...item,
										counters: {
											1: counter,
										},
									}
								: item,
						),
					},
				};
			},
		});
	}
	for (const kind of [
		"cursor-behind",
		"duplicate-role",
		"missing-home",
		"missing-item-definition",
		"foreign-counter",
		"null-counters",
		"omitted-counters",
	] as const) {
		cases.push({
			name: kind,
			accepted: kind === "omitted-counters",
			change: () => {
				const checkpoint = structuredClone(fixture.checkpoint);
				const item = checkpoint.state.items[0];
				assert.ok(item);
				return match(kind)
					.with("cursor-behind", () => {
						checkpoint.identityCursor = 0;
						return checkpoint;
					})
					.with("duplicate-role", () => {
						item.revision = item.id;
						return checkpoint;
					})
					.with("missing-home", () => {
						checkpoint.state.spaces = [];
						return checkpoint;
					})
					.with("missing-item-definition", () => {
						item.itemUid = 4000000000;
						return checkpoint;
					})
					.with("foreign-counter", () => {
						item.counters = {
							4000000000: {
								value: 1,
								min: 0,
								max: 10,
							},
						};
						return checkpoint;
					})
					.with("omitted-counters", () => {
						delete item.counters;
						return checkpoint;
					})
					.with("null-counters", () => ({
						...checkpoint,
						state: {
							...checkpoint.state,
							items: [
								{
									...item,
									counters: null,
								},
								...checkpoint.state.items.slice(1),
							],
						},
					}))
					.exhaustive();
			},
		});
	}
	for (const [name, transition, accepted] of [
		[
			"omitted-transition",
			undefined,
			true,
		],
		[
			"null-transition",
			null,
			false,
		],
		[
			"zero-duration",
			{
				fromAtmosphereUid: 4,
				duration: 0,
				elapsed: 0,
			},
			false,
		],
		[
			"completed-transition",
			{
				fromAtmosphereUid: 4,
				duration: 1,
				elapsed: 1,
			},
			false,
		],
		[
			"active-transition",
			{
				fromAtmosphereUid: 4,
				duration: 1,
				elapsed: 0.5,
			},
			true,
		],
	] as const) {
		cases.push({
			name: `atmosphere-${name}`,
			accepted,
			change: (checkpoint) => ({
				...checkpoint,
				state: {
					...checkpoint.state,
					atmosphereBySpace: {
						1: {
							atmosphereUid: 4,
							...(transition === undefined
								? {}
								: {
										transition,
									}),
						},
					},
				},
			}),
		});
	}
	cases.push({
		name: "all-zero-rng",
		accepted: false,
		change: (checkpoint) => ({
			...checkpoint,
			random: [
				0,
				0,
				0,
				0,
			],
		}),
	});
	cases.push({
		name: "omitted-entry-seen",
		accepted: true,
		change: (checkpoint) => {
			const { entrySeen: _entrySeen, ...state } = checkpoint.state;
			return {
				...checkpoint,
				state,
			};
		},
	});
	for (const candidate of cases) {
		const exit = yield* Effect.exit(
			Effect.gen(function* () {
				const checkpoint = candidate.change(structuredClone(fixture.checkpoint));
				const parsed = CheckpointSchema.safeParse(checkpoint);
				if (candidate.accepted)
					assert.ok(parsed.success, candidate.name + ": authored accepted fixture shape");
				let expectedCheckpoint = parsed.success ? parsed.data : undefined;
				if (expectedCheckpoint !== undefined && candidate.name === "omitted-entry-seen") {
					expectedCheckpoint = {
						...expectedCheckpoint,
						state: {
							...expectedCheckpoint.state,
							entrySeen: false,
						},
					};
				}
				const input = wireFn({
					config: readCoreGameConfigFn(config),
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				const foreignItem = fixture.checkpoint.state.items[0];
				assert.ok(foreignItem);
				const expectedError = match(candidate.name)
					.with("missing-item-definition", () => [
						EngineErrorCode.ItemNotFoundError,
						[
							Skb2.FailureField.itemUid,
							4000000000,
						],
					])
					.with("foreign-counter", () => ({
						code: EngineErrorCode.RuntimeInvalidError,
						result: {
							issues: [
								{
									type: "item:counter",
									itemId: foreignItem.id,
									counterUid: 4000000000,
									reason: "unexpected",
								},
							],
						},
					}))
					.with("atmosphere-zero-duration", "atmosphere-completed-transition", () => ({
						code: EngineErrorCode.RuntimeInvalidError,
						result: {
							issues: [
								{
									type: "atmosphere:state",
									space: 1,
								},
							],
						},
					}))
					.otherwise(() => ({
						code: EngineErrorCode.InvalidRuntime,
					}));
				const observations = [];
				const inspections = {
					native: 0,
					wasm: 0,
				};
				for (const host of bindings) {
					const { binding } = host;
					const created = yield* Effect.result(
						Effect.try({
							try: () => binding.createFn(binding.encodeFn(input)),
							catch: (cause) => cause,
						}),
					);
					assert.equal(
						Result.isSuccess(created),
						candidate.accepted,
						candidate.name + "/" + host.name + ": authored admission result",
					);
					if (Result.isSuccess(created)) {
						try {
							assert.ok(parsed.success);
							const raw = binding.decodeFn(created.success.snapshot());
							const admitted = CheckpointSchema.parse(raw);
							assert.deepEqual(
								admitted,
								raw,
								candidate.name + ": reader repaired admitted snapshot",
							);
							assert.deepEqual(
								raw,
								wireFn(expectedCheckpoint),
								candidate.name + ": explicit admission normalization",
							);
							yield* inspectParityEngineFx(host, created.success, admitted, false);
							inspections[host.name]++;
							observations.push({
								kind: "ok",
								checkpoint: raw,
							});
						} finally {
							created.success.free();
						}
					} else {
						const error = created.failure;
						assert.ok(error instanceof Error);
						assert.equal(
							error.message,
							"",
							candidate.name + ": empty host error message",
						);
						const bytes: unknown = Object.getOwnPropertyDescriptor(
							error,
							"nativeError",
						)?.value;
						assert.ok(
							bytes instanceof Uint8Array,
							candidate.name + ": missing binary constructor failure",
						);
						const failure = EngineErrorSchema.parse(binding.decodeFn(bytes));
						assert.equal(
							Object.getOwnPropertyDescriptor(error, "code")?.value,
							readEngineErrorCodeFn(failure),
							candidate.name + ": direct code",
						);
						assert.deepEqual(
							failure,
							expectedError,
							candidate.name +
								"/" +
								host.name +
								": complete authored numeric failure",
						);
						observations.push({
							kind: "error",
							error: failure,
						});
					}
				}
				assert.deepEqual(
					observations[0],
					observations[1],
					candidate.name + ": native/WASM admission equality",
				);
				return {
					name: candidate.name,
					accepted: candidate.accepted,
					inspections,
					evidence: {
						input,
						expected: observations[0],
					},
				};
			}),
		);
		if (Exit.isFailure(exit))
			failures.push({
				name: candidate.name,
				detail: Cause.pretty(exit.cause),
			});
		else rows.push(exit.value);
	}

	return {
		rows,
		failures,
	};
});

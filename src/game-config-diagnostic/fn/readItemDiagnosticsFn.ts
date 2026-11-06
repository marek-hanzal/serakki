import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { match } from "ts-pattern";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { encodeGameConfigJsonFn } from "~/game-config/fn/encodeGameConfigJsonFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readMissingDefaultProductionDiagnosticsFn } from "./readMissingDefaultProductionDiagnosticsFn";
import { CounterBoundsSchema } from "~/counter/schema/CounterBoundsSchema";
import { resolveModValueFn } from "~/influence/fn/resolveModValueFn";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { matchesBoardDistanceFn } from "~/item-location/fn/matchesBoardDistanceFn";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";

export namespace readItemDiagnosticsFn {
	export interface Props {
		readonly config: GameConfig;
		readonly projectId: string;
		readonly revision: number;
		readonly itemUid: string;
	}

	export interface Source {
		readonly itemUid: string;
		readonly section: "identity" | "production" | "lines" | "conditions" | "counters";
		readonly definitionUid?: string;
		readonly label: string;
		readonly path: DiagnosticPathSchema.Type;
	}

	export interface Finding {
		readonly id: string;
		readonly code:
			| "item:missing-default-production"
			| "production:payment-live-gate"
			| "counter:invalid-bound-scenario";
		readonly severity: typeof DiagnosticSeverityEnumSchema.enum.Warning;
		readonly title: string;
		readonly detail: string;
		readonly evidence: string;
		readonly recommendation: string;
		readonly sources: readonly Source[];
	}

	export interface Report {
		readonly projectId: string;
		readonly projectTitle: string;
		readonly revision: number;
		readonly itemUid: string;
		readonly itemTitle: string;
		readonly snapshotId: string;
		readonly findings: readonly Finding[];
		readonly coverage: readonly string[];
	}
}

const readSourceFn = (
	item: ItemSchema.Type,
	section: readItemDiagnosticsFn.Source["section"],
	label: string,
	path: DiagnosticPathSchema.Type,
	definitionUid?: string,
): readItemDiagnosticsFn.Source => ({
	itemUid: item.uid,
	section,
	definitionUid,
	label,
	path: [
		"items",
		item.uid,
		...path,
	],
});

const readFindingIdFn = (...parts: string[]) =>
	parts.map((part) => part.replaceAll("%", "%25").replaceAll("/", "%2F")).join("/");

const readTargetFn = (ownerItemUid: string, target: ExactItemTargetSchema.Type) =>
	match(target)
		.with(
			{
				type: "self",
			},
			() => ({
				itemUid: ownerItemUid,
				distance: "self" as const,
				exact: true,
			}),
		)
		.with(
			{
				type: "query",
			},
			({ itemUid, distance }) => ({
				itemUid,
				distance,
				exact: false,
			}),
		)
		.exhaustive();

/** Queries share the Production origin; 0, 1, 2 and >2 cover every authored reach class. */
const readPaymentOverlapFn = (
	itemUid: string,
	input: CounterInputSchema.Type,
	rule: CounterRuleSchema.Type,
): "exact" | "possible" | undefined => {
	if (input.counterUid !== rule.counterUid) return undefined;
	const payer = readTargetFn(itemUid, input.target);
	const reader = readTargetFn(itemUid, rule.target);
	if (payer.itemUid !== reader.itemUid) return undefined;
	if (payer.exact && reader.exact) return "exact";
	const origin = {
		scope: "board",
		space: "diagnostic:origin",
		position: {
			x: 0,
			y: 0,
		},
	} as const;
	return [
		0,
		1,
		2,
		3,
	].some((x) => {
		const location = {
			...origin,
			position: {
				x,
				y: 0,
			},
		};
		return (
			matchesBoardDistanceFn({
				location,
				origin,
				distance: payer.distance,
			}) &&
			matchesBoardDistanceFn({
				location,
				origin,
				distance: reader.distance,
			})
		);
	})
		? "possible"
		: undefined;
};

/** Enumerates structural dependencies of one live gate, without evaluating its boolean result. */
const readPaymentDependenciesFn = (
	item: ItemSchema.Type,
	input: CounterInputSchema.Type,
	condition: ConditionSchema.Type,
) => {
	const sources = new Map<string, readItemDiagnosticsFn.Source>();
	let possible = false;
	const conditionIndex = item.conditions.findIndex(({ uid }) => uid === condition.uid);
	const negated = new Map<ConditionSchema.Group, boolean>();
	for (const { node, parent, index, path } of readConditionNodesFn(condition.root)) {
		const inverted =
			(parent === undefined ? false : (negated.get(parent) ?? false)) !== (node.not ?? false);
		if (node.type === "group") negated.set(node, inverted);
		if (node.type !== "counter") continue;
		// A decrease can falsify a minimum or satisfy a maximum; NOT reverses the direction.
		if ((inverted ? node.max : node.min) === undefined) continue;
		const overlap = readPaymentOverlapFn(item.uid, input, node);
		if (overlap === undefined) continue;
		possible ||= overlap === "possible";
		sources.set(
			readFindingIdFn(condition.uid, JSON.stringify(path), String(inverted)),
			readSourceFn(
				item,
				"conditions",
				`${parent === undefined ? readSingleLineValueFn(condition.title) : `Group ${readSingleLineValueFn(parent.title)} (${readSingleLineValueFn(parent.uid)})`}, ${inverted ? "NOT " : ""}Counter Rule ${index + 1}`,
				[
					"conditions",
					conditionIndex,
					...path,
				],
				condition.uid,
			),
		);
	}

	return {
		sources: [
			...sources.values(),
		],
		possible,
	};
};

const readPaymentFindingsFn = (
	config: GameConfig,
	item: ItemSchema.Type,
): readItemDiagnosticsFn.Finding[] => {
	const findings: readItemDiagnosticsFn.Finding[] = [];
	for (const [productionIndex, production] of (item.production?.lines ?? []).entries()) {
		const line = production;
		for (const [inputIndex, input] of line.input.entries()) {
			if (input.type !== "counter") continue;
			const payer = readTargetFn(item.uid, input.target);
			const counterItem = config.itemById.get(payer.itemUid);
			const counter = counterItem?.counters?.find(({ uid }) => uid === input.counterUid);
			if (counterItem === undefined || counter === undefined) continue;
			if (production.available !== undefined) {
				const gate = "available";
				const conditionIndex = item.conditions.findIndex(
					({ uid }) => uid === production[gate],
				);
				const condition = item.conditions[conditionIndex];
				if (condition === undefined) continue;
				const dependencies = readPaymentDependenciesFn(item, input, condition);
				if (dependencies.sources.length === 0) continue;
				findings.push({
					id: readFindingIdFn(
						"production:payment-live-gate",
						item.uid,
						production.uid,
						String(inputIndex),
						gate,
					),
					code: "production:payment-live-gate",
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
					title: "Paid Counter also controls continuation",
					detail: `Production ${readSingleLineValueFn(production.uid)} uses Line ${readSingleLineValueFn(line.title)} and pays ${input.cost} ${readSingleLineValueFn(counter.title)} from ${readSingleLineValueFn(counterItem.title)} at start. Its live Available Condition also reads that Counter. If the complete gate becomes blocking after payment, an already paid Job can pause. Affordability is not checked again during progress.`,
					evidence: `${dependencies.possible ? "Possible payer overlap: a query may read the paid instance; other matching instances can keep its existential Rule true." : "Exact self dependency: payment and Rule read the same runtime instance and Item-local Counter."} Condition ${readSingleLineValueFn(condition.title)} combines RuleSets with OR; Rules use AND, with occurrence and group NOT preserved. This dependency does not prove that the complete gate changes or that a Job always pauses.`,
					recommendation:
						"If this gate only checks affordability, remove the redundant balance requirement through normal Production/Condition editing: the Counter Input already checks and pays the cost at start. Keep the gate when ongoing balance should deliberately control progress.",
					sources: [
						readSourceFn(
							item,
							"production",
							`Production use ${readSingleLineValueFn(production.uid)}`,
							[
								"production",
								"lines",
								productionIndex,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"production",
							`Line ${readSingleLineValueFn(line.title)} (${readSingleLineValueFn(line.uid)}), Counter Input ${inputIndex + 1}`,
							[
								"production",
								"lines",
								productionIndex,
								"input",
								inputIndex,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"production",
							`Production Available binding`,
							[
								"production",
								"lines",
								productionIndex,
								gate,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"conditions",
							`Condition ${readSingleLineValueFn(condition.title)} (${readSingleLineValueFn(condition.uid)})`,
							[
								"conditions",
								conditionIndex,
							],
							condition.uid,
						),
						readSourceFn(
							counterItem,
							"counters",
							`Paid Counter ${readSingleLineValueFn(counter.title)} (${readSingleLineValueFn(counter.uid)}) on ${readSingleLineValueFn(counterItem.title)}`,
							[
								"counters",
								(counterItem.counters ?? []).findIndex(
									({ uid }) => uid === counter.uid,
								),
							],
							counter.uid,
						),
						...dependencies.sources,
					],
				});
			}
		}
	}
	return findings;
};

/** Scenarios group shared Conditions; they never pretend independently toggled Influences are reachable. */
const readBoundsFindingsFn = (item: ItemSchema.Type): readItemDiagnosticsFn.Finding[] => {
	const findings: readItemDiagnosticsFn.Finding[] = [];
	for (const [counterIndex, counter] of (item.counters ?? []).entries()) {
		const influences = (
			[
				"min",
				"max",
			] as const
		).flatMap((bound) =>
			(counter[bound]?.influences ?? []).map((influence, index) => ({
				influence,
				index,
				bound,
			})),
		);
		const conditionUids = [
			...new Set(influences.map(({ influence }) => influence.conditionUid)),
		].sort();
		const scenarios = new Map<string, readonly string[]>();
		for (const uid of conditionUids.slice(0, 32))
			scenarios.set(readFindingIdFn(uid), [
				uid,
			]);
		if (conditionUids.length > 1)
			scenarios.set(readFindingIdFn(...conditionUids), conditionUids);
		for (const activeUids of scenarios.values()) {
			const active = new Set(activeUids);
			const isActiveFn = (influence: InfluenceSchema.Type) =>
				active.has(influence.conditionUid);
			const bounds = CounterBoundsSchema.safeParse({
				min:
					counter.min === undefined
						? undefined
						: resolveModValueFn(counter.min, isActiveFn, 100),
				max:
					counter.max === undefined
						? undefined
						: resolveModValueFn(counter.max, isActiveFn, 100),
			});
			if (bounds.success) continue;
			const selected = influences.filter(({ influence }) => isActiveFn(influence));
			const conditionSources = activeUids.flatMap((uid) => {
				const index = item.conditions.findIndex((condition) => condition.uid === uid);
				const condition = item.conditions[index];
				return condition === undefined
					? []
					: [
							readSourceFn(
								item,
								"conditions",
								`Active Condition ${readSingleLineValueFn(condition.title)} (${readSingleLineValueFn(uid)})`,
								[
									"conditions",
									index,
								],
								uid,
							),
						];
			});
			findings.push({
				id: readFindingIdFn(
					"counter:invalid-bound-scenario",
					item.uid,
					counter.uid,
					...activeUids,
				),
				code: "counter:invalid-bound-scenario",
				severity: DiagnosticSeverityEnumSchema.enum.Warning,
				title: "An assumed activation produces invalid Counter bounds",
				detail: `${readSingleLineValueFn(counter.title)} has base bounds ${counter.min?.base ?? "open"}…${counter.max?.base ?? "open"}. With ${selected.map(({ influence, bound }) => `${readSingleLineValueFn(influence.title)}: ${readInfluenceChangeLabelFn(influence.modifier, bound === "min" ? "minimum" : "maximum")}`).join("; ")} active and all other bound Influences inactive, the canonical bounds calculation rejects the result (reversed, non-finite, outside the technical range). If reached during automatic playback, invalid bounds freeze the session without publishing that step.`,
				evidence: `Conditional arithmetic witness only: assume ${activeUids.length === conditionUids.length ? "all selected Conditions true" : "this Condition true and the other selected Conditions false"}. Shared Condition UIDs switch together. No Condition is evaluated; OR/NOT, dependencies and reachability may make this assignment impossible. This is a possible configuration hazard, not a proven reachable state.`,
				recommendation:
					"Adjust the selected bound changes or their activation Conditions if unintended. Check every combination used by the content with the canonical bounds calculation before release; this limited advisory does not establish that the other combinations are safe.",
				sources: [
					readSourceFn(
						item,
						"counters",
						`Counter ${readSingleLineValueFn(counter.title)} (${readSingleLineValueFn(counter.uid)})`,
						[
							"counters",
							counterIndex,
						],
						counter.uid,
					),
					...selected.map(({ influence, index, bound }) =>
						readSourceFn(
							item,
							"counters",
							`Influence ${readSingleLineValueFn(influence.title)} (${readSingleLineValueFn(influence.uid)}): ${readInfluenceChangeLabelFn(influence.modifier, bound === "min" ? "minimum" : "maximum")}`,
							[
								"counters",
								counterIndex,
								bound,
								"influences",
								index,
							],
							counter.uid,
						),
					),
					...conditionSources,
				],
			});
		}
	}
	return findings;
};

/** Read one accepted config snapshot; no Runtime, Condition evaluation, cache or authoring mutation. */
export const readItemDiagnosticsFn = ({
	config,
	projectId,
	revision,
	itemUid,
}: readItemDiagnosticsFn.Props): readItemDiagnosticsFn.Report | undefined => {
	const item = config.itemById.get(itemUid);
	if (item === undefined) return undefined;
	const missingDefault = readMissingDefaultProductionDiagnosticsFn(itemUid, item).map(
		(diagnostic): readItemDiagnosticsFn.Finding => {
			const metadata = match(diagnostic)
				.with(
					{
						purpose: "ui",
					},
					() => ({
						recommendation:
							"Select the intended Default in Production, or choose Detail, Reaction or full Production UI in Item settings.",
						sourceLabel: "Item UI",
					}),
				)
				.with(
					{
						purpose: "trigger",
					},
					() => ({
						recommendation:
							"Select the intended Default in Production, or choose the Open trigger in Item settings.",
						sourceLabel: "Item trigger",
					}),
				)
				.exhaustive();
			return {
				id: readFindingIdFn(diagnostic.code, item.uid, diagnostic.purpose),
				code: diagnostic.code,
				severity: diagnostic.severity,
				title: "Missing Default Production",
				detail: diagnostic.message,
				evidence:
					"Authored structural absence. Hidden, running, unaffordable or unavailable Defaults are still configured and do not produce this advisory.",
				recommendation: metadata.recommendation,
				sources: [
					readSourceFn(item, "identity", metadata.sourceLabel, [
						diagnostic.purpose,
					]),
					readSourceFn(item, "production", "Default selection", [
						"production",
					]),
				],
			};
		},
	);
	const findings = new Map(
		[
			...missingDefault,
			...readPaymentFindingsFn(config, item),
			...readBoundsFindingsFn(item),
		].map((finding) => [
			finding.id,
			finding,
		]),
	);
	return {
		projectId,
		projectTitle: config.meta.title,
		revision,
		itemUid,
		itemTitle: item.title,
		snapshotId: `sha256:${bytesToHex(sha256(new TextEncoder().encode(encodeGameConfigJsonFn(config))))}`,
		findings: [
			...findings.values(),
		].sort((left, right) => {
			if (left.id === right.id) return 0;
			return left.id < right.id ? -1 : 1;
		}),
		coverage: [
			"Checks: missing authored Default for Simple Production UI / Default Production trigger; Production Counter payment versus live Enable/Disable Counter Rules; invalid Counter-bound activation scenarios.",
			"Payment checks follow local Condition tree references and exact Counter namespaces, retaining OR/AND/NOT/veto uncertainty and query overlap. They exclude Show/Hide, immediate consumers and decreases that cannot make that Rule block progress. They do not evaluate the complete gate or future duration Influences.",
			"Bounds checks use canonical arithmetic for the first 32 distinct selected Conditions alone (UID order) and for all selected Conditions together. Other activation combinations, dependency triggers and reachability are not analyzed. Conditions sharing a UID switch together; equivalent or contradictory Conditions are not solved.",
			"No supported findings is not proof of safe or complete gameplay. Advisories never block Save/Build, change content, advance a Board or replace release validation of all used bounds combinations.",
		],
	};
};

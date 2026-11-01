import { match } from "ts-pattern";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { encodeGameConfigJsonFn } from "~/game-config/fn/encodeGameConfigJsonFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readMissingDefaultProductionDiagnosticsFn } from "./readMissingDefaultProductionDiagnosticsFn";
import { resolveCounterBoundsFn } from "~/counter/fn/resolveCounterBoundsFn";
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
		readonly section:
			| "identity"
			| "production"
			| "lines"
			| "conditions"
			| "rulesets"
			| "counters"
			| "influences";
		readonly definitionUid?: string;
		readonly label: string;
		/** RFC 6901 pointer into the canonical project configuration. */
		readonly path: string;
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
	path: `/${[
		"items",
		item.uid,
		...path,
	]
		.map((part) => String(part).replaceAll("~", "~0").replaceAll("/", "~1"))
		.join("/")}`,
});

const readFindingIdFn = (...parts: string[]) =>
	parts.map((part) => part.replaceAll("%", "%25").replaceAll("/", "%2F")).join("/");

const readTargetFn = (ownerItemUid: string, target: CounterTargetSchema.Type) =>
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
			({ query }) => ({
				itemUid: query.selector.itemUid,
				distance: query.distance,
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
	gate: "enable" | "disable",
	condition: ConditionSchema.Type,
) => {
	const sources = new Map<string, readItemDiagnosticsFn.Source>();
	let possible = false;
	for (const reference of condition.ruleSets) {
		const ruleSetIndex = item.ruleSets.findIndex(({ uid }) => uid === reference.ruleSetUid);
		const ruleSet = item.ruleSets[ruleSetIndex];
		if (ruleSet === undefined) continue;
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			if (rule.type !== "counter") continue;
			// A decrease can falsify a minimum or satisfy a maximum. Negations and veto reverse that direction.
			const needsMinimum = (gate === "enable") !== (reference.not !== rule.not);
			if ((needsMinimum ? rule.min : rule.max) === undefined) continue;
			const overlap = readPaymentOverlapFn(item.uid, input, rule);
			if (overlap === undefined) continue;
			possible ||= overlap === "possible";
			sources.set(
				readFindingIdFn(ruleSet.uid, String(ruleIndex), String(reference.not)),
				readSourceFn(
					item,
					"rulesets",
					`${reference.not ? "NOT " : ""}RuleSet ${ruleSet.title} (${ruleSet.uid}), ${rule.not ? "NOT " : ""}Counter Rule ${ruleIndex + 1}`,
					[
						"ruleSets",
						ruleSetIndex,
						"rules",
						ruleIndex,
					],
					ruleSet.uid,
				),
			);
		}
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
		const lineIndex = item.lines.findIndex(({ uid }) => uid === production.lineUid);
		const line = item.lines[lineIndex];
		if (line === undefined) continue;
		for (const [inputIndex, input] of line.input.entries()) {
			if (input.type !== "counter") continue;
			const payer = readTargetFn(item.uid, input.target);
			const counterItem = config.itemById.get(payer.itemUid);
			const counter = counterItem?.counters?.find(({ uid }) => uid === input.counterUid);
			if (counterItem === undefined || counter === undefined) continue;
			for (const gate of [
				"enable",
				"disable",
			] as const) {
				const conditionIndex = item.conditions.findIndex(({ uid }) => uid === line[gate]);
				const condition = item.conditions[conditionIndex];
				if (condition === undefined) continue;
				const dependencies = readPaymentDependenciesFn(item, input, gate, condition);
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
					detail: `Production ${production.uid} uses Line ${line.title} and pays ${input.cost} ${counter.title} from ${counterItem.title} at start. Its live ${gate === "enable" ? "Enable" : "Disable"} Condition also reads that Counter. If the complete gate becomes blocking after payment, an already paid Job can pause. Affordability is not checked again during progress.`,
					evidence: `${dependencies.possible ? "Possible payer overlap: a query may read the paid instance; other matching instances can keep its existential Rule true." : "Exact self dependency: payment and Rule read the same runtime instance and Item-local Counter."} Condition ${condition.title} combines RuleSets with OR; Rules use AND, with occurrence NOT and the Disable veto preserved. This dependency does not prove that the complete gate changes or that a Job always pauses.`,
					recommendation:
						"If this gate only checks affordability, remove the redundant balance requirement through normal Line/Condition editing: the Counter Input already checks and pays the cost at start. Keep the gate when ongoing balance should deliberately control progress.",
					sources: [
						readSourceFn(
							item,
							"production",
							`Production use ${production.uid}`,
							[
								"production",
								"lines",
								productionIndex,
							],
							production.uid,
						),
						readSourceFn(
							item,
							"lines",
							`Line ${line.title} (${line.uid}), Counter Input ${inputIndex + 1}`,
							[
								"lines",
								lineIndex,
								"input",
								inputIndex,
							],
							line.uid,
						),
						readSourceFn(
							item,
							"lines",
							`Line ${gate === "enable" ? "Enable" : "Disable"} binding`,
							[
								"lines",
								lineIndex,
								gate,
							],
							line.uid,
						),
						readSourceFn(
							item,
							"conditions",
							`Condition ${condition.title} (${condition.uid})`,
							[
								"conditions",
								conditionIndex,
							],
							condition.uid,
						),
						readSourceFn(
							counterItem,
							"counters",
							`Paid Counter ${counter.title} (${counter.uid}) on ${counterItem.title}`,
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
		const influences = (counter.influences ?? []).flatMap((uid) => {
			const index = item.influences.findIndex((influence) => influence.uid === uid);
			return index < 0
				? []
				: [
						{
							influence: item.influences[index],
							index,
						},
					];
		});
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
			const bounds = resolveCounterBoundsFn(
				counter,
				influences.map(({ influence }) => ({
					influence,
					condition: {
						active: active.has(influence.conditionUid),
					},
				})),
			);
			if (bounds !== undefined) continue;
			const selected = influences.filter(({ influence }) =>
				active.has(influence.conditionUid),
			);
			const conditionSources = activeUids.flatMap((uid) => {
				const index = item.conditions.findIndex((condition) => condition.uid === uid);
				const condition = item.conditions[index];
				return condition === undefined
					? []
					: [
							readSourceFn(
								item,
								"conditions",
								`Active Condition ${condition.title} (${uid})`,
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
				detail: `${counter.title} has base bounds ${counter.min ?? "open"}…${counter.max ?? "open"}. With ${selected.map(({ influence }) => `${influence.title}: ${readInfluenceChangeLabelFn(influence.modifier)}`).join("; ")} active and all other bound Influences inactive, the canonical bounds calculation rejects the result (reversed, non-finite, outside the technical range, or an incompatible binding). If reached during automatic playback, invalid bounds freeze the session without publishing that step.`,
				evidence: `Conditional arithmetic witness only: assume ${activeUids.length === conditionUids.length ? "all selected Conditions true" : "this Condition true and the other selected Conditions false"}. Shared Condition UIDs switch together. No Condition is evaluated; OR/NOT, dependencies and reachability may make this assignment impossible. This is a possible configuration hazard, not a proven reachable state.`,
				recommendation:
					"Adjust the selected bound changes or their activation Conditions if unintended. Check every combination used by the content with the canonical bounds calculation before release; this limited advisory does not establish that the other combinations are safe.",
				sources: [
					readSourceFn(
						item,
						"counters",
						`Counter ${counter.title} (${counter.uid})`,
						[
							"counters",
							counterIndex,
						],
						counter.uid,
					),
					...selected.map(({ influence, index }) =>
						readSourceFn(
							item,
							"influences",
							`Influence ${influence.title} (${influence.uid}): ${readInfluenceChangeLabelFn(influence.modifier)}`,
							[
								"influences",
								index,
							],
							influence.uid,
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
			"Payment checks follow local Condition → RuleSet → Rule references and exact Counter namespaces, retaining OR/AND/NOT/veto uncertainty and query overlap. They exclude Show/Hide, immediate consumers and decreases that cannot make that Rule block progress. They do not evaluate the complete gate or future duration Influences.",
			"Bounds checks use canonical arithmetic for the first 32 distinct selected Conditions alone (UID order) and for all selected Conditions together. Other activation combinations, dependency triggers and reachability are not analyzed. Conditions sharing a UID switch together; equivalent or contradictory Conditions are not solved.",
			"No supported findings is not proof of safe or complete gameplay. Advisories never block Save/Build, change content, advance a Board or replace release validation of all used bounds combinations.",
		],
	};
};

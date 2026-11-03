import knowledgeOverview from "../../../wiki/_internal/studio/overview.md?raw";
import knowledgeAuthoring from "../../../wiki/_internal/studio/authoring.md?raw";
import knowledgeAuthoringProject from "../../../wiki/_internal/studio/authoring-project.md?raw";
import knowledgeAuthoringItems from "../../../wiki/_internal/studio/authoring-items.md?raw";
import knowledgeAuthoringLogic from "../../../wiki/_internal/studio/authoring-logic.md?raw";
import knowledgeAuthoringSpaces from "../../../wiki/_internal/studio/authoring-spaces.md?raw";
import knowledgeAuthoringAtmospheres from "../../../wiki/_internal/studio/authoring-atmospheres.md?raw";
import knowledgeAuthoringResources from "../../../wiki/_internal/studio/authoring-resources.md?raw";
import knowledgeAuthoringTranslations from "../../../wiki/_internal/studio/authoring-translations.md?raw";
import knowledgeAuthoringNotes from "../../../wiki/_internal/studio/authoring-notes.md?raw";
import knowledgeGameplay from "../../../wiki/_internal/studio/gameplay.md?raw";
import knowledgeGameplayModel from "../../../wiki/_internal/studio/gameplay-model.md?raw";
import knowledgeGameplaySpaces from "../../../wiki/_internal/studio/gameplay-spaces.md?raw";
import knowledgeGameplayLines from "../../../wiki/_internal/studio/gameplay-lines.md?raw";
import knowledgeGameplayInteractions from "../../../wiki/_internal/studio/gameplay-interactions.md?raw";
import knowledgeGameplayRules from "../../../wiki/_internal/studio/gameplay-rules.md?raw";
import knowledgeGameplayOutcomes from "../../../wiki/_internal/studio/gameplay-outcomes.md?raw";
import knowledgePatterns from "../../../wiki/_internal/studio/patterns.md?raw";
import knowledgeBoard from "../../../wiki/_internal/studio/board.md?raw";

/** One catalogue owns discoverable topic IDs, index entries and bundled source. */
export const KnowledgeCatalog = [
	{
		topic: "overview",
		description: "Start here: tool contracts, working rules and topic navigation.",
		text: knowledgeOverview,
	},
	{
		topic: "authoring",
		parent: "overview",
		description: "Guarded saved writes; choose a focused authoring workflow.",
		text: knowledgeAuthoring,
	},
	{
		topic: "authoring-project",
		parent: "authoring",
		description:
			"Project metadata, audio playlists, new-Space defaults, validation and external-file Refresh.",
		text: knowledgeAuthoringProject,
	},
	{
		topic: "authoring-items",
		parent: "authoring",
		description:
			"Item discovery, diagnostics, Lines, Production, commit receipts, batch recipes and deletion.",
		text: knowledgeAuthoringItems,
	},
	{
		topic: "authoring-logic",
		parent: "authoring",
		description:
			"Counters, Conditions, Influences, Reactions, selectors and atomic consumer bindings.",
		text: knowledgeAuthoringLogic,
	},
	{
		topic: "authoring-spaces",
		parent: "authoring",
		description:
			"Resize a Space, edit its playable mask and initial placements, set startup Spaces and author Space Lines.",
		text: knowledgeAuthoringSpaces,
	},
	{
		topic: "authoring-atmospheres",
		parent: "authoring",
		description:
			"Atmosphere discovery, lighting definitions, Space assignment and guarded deletion.",
		text: knowledgeAuthoringAtmospheres,
	},
	{
		topic: "authoring-resources",
		parent: "authoring",
		description: "Artwork discovery/import, Materials, Item lighting and resource deletion.",
		text: knowledgeAuthoringResources,
	},
	{
		topic: "authoring-translations",
		parent: "authoring",
		description:
			"Export translations, patch missing entries, import complete languages and delete translations.",
		text: knowledgeAuthoringTranslations,
	},
	{
		topic: "authoring-notes",
		parent: "authoring",
		description:
			"Discover Notes and update Markdown and links using exact freshness timestamps.",
		text: knowledgeAuthoringNotes,
	},
	{
		topic: "gameplay",
		parent: "overview",
		description: "Choose engine semantics and complete compound behavior recipes.",
		text: knowledgeGameplay,
	},
	{
		topic: "gameplay-model",
		parent: "gameplay",
		description: "World time, Item definitions versus live instances, lighting and artwork.",
		text: knowledgeGameplayModel,
	},
	{
		topic: "gameplay-spaces",
		parent: "gameplay",
		description:
			"Space geometry, execution origin, initial rooms and portable containers with separate Item/player routes.",
		text: knowledgeGameplaySpaces,
	},
	{
		topic: "gameplay-lines",
		parent: "gameplay",
		description:
			"Line inputs, Production Jobs and queues, immediate consumers, Lifetime and Interval.",
		text: knowledgeGameplayLines,
	},
	{
		topic: "gameplay-interactions",
		parent: "gameplay",
		description:
			"Directional interaction ownership, rollback and a complete tool replacement recipe.",
		text: knowledgeGameplayInteractions,
	},
	{
		topic: "gameplay-rules",
		parent: "gameplay",
		description:
			"Queries, local gates, Counter and Production Influences and named Condition recipes.",
		text: knowledgeGameplayRules,
	},
	{
		topic: "gameplay-outcomes",
		parent: "gameplay",
		description:
			"Placement, movement, removal, playlists, physical markers, Atmospheres and targeted Drop.",
		text: knowledgeGameplayOutcomes,
	},
	{
		topic: "patterns",
		parent: "overview",
		description: "Combined system designs, gameplay patterns and graph discovery.",
		text: knowledgePatterns,
	},
	{
		topic: "board",
		parent: "overview",
		description: "Live Board admission, commands, runtime reads and typed proof recipes.",
		text: knowledgeBoard,
	},
] as const;

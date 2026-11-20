import knowledgeOverview from "../../../../docs/mcp/overview.md?raw";
import knowledgeAuthoringProject from "../../../../docs/mcp/authoring-project.md?raw";
import knowledgeAuthoringItems from "../../../../docs/mcp/authoring-items.md?raw";
import knowledgeAuthoringLogic from "../../../../docs/mcp/authoring-logic.md?raw";
import knowledgeAuthoringSpaces from "../../../../docs/mcp/authoring-spaces.md?raw";
import knowledgeAuthoringAtmospheres from "../../../../docs/mcp/authoring-atmospheres.md?raw";
import knowledgeAuthoringResources from "../../../../docs/mcp/authoring-resources.md?raw";
import knowledgeAuthoringTranslations from "../../../../docs/mcp/authoring-translations.md?raw";
import knowledgeAuthoringNotes from "../../../../docs/mcp/authoring-notes.md?raw";
import knowledgeGameplay from "../../../../docs/mcp/gameplay.md?raw";
import knowledgeGameplayModel from "../../../../docs/mcp/gameplay-model.md?raw";
import knowledgeGameplaySpaces from "../../../../docs/mcp/gameplay-spaces.md?raw";
import knowledgeGameplayLines from "../../../../docs/mcp/gameplay-lines.md?raw";
import knowledgeGameplayInteractions from "../../../../docs/mcp/gameplay-interactions.md?raw";
import knowledgeGameplayRules from "../../../../docs/mcp/gameplay-rules.md?raw";
import knowledgeGameplayOutcomes from "../../../../docs/mcp/gameplay-outcomes.md?raw";
import knowledgePatterns from "../../../../docs/mcp/patterns.md?raw";
import knowledgeGraph from "../../../../docs/mcp/graph.md?raw";
import knowledgeBoard from "../../../../docs/mcp/board.md?raw";

/** One catalogue owns discoverable topic IDs, index entries and bundled source. */
export const KnowledgeCatalog = [
	{
		topic: "overview",
		description: "Start here: task routing, working rules, UID kinds and topic navigation.",
		text: knowledgeOverview,
	},
	{
		topic: "authoring-project",
		parent: "overview",
		description:
			"Project metadata, audio playlists, new-Space defaults, validation and external-file Refresh.",
		text: knowledgeAuthoringProject,
	},
	{
		topic: "authoring-items",
		parent: "overview",
		description:
			"Create a new Item end to end, Item discovery, Lines, receipts, batches and deletion.",
		text: knowledgeAuthoringItems,
	},
	{
		topic: "authoring-logic",
		parent: "overview",
		description: "Counters, Conditions, selectors and atomic consumer bindings.",
		text: knowledgeAuthoringLogic,
	},
	{
		topic: "authoring-spaces",
		parent: "overview",
		description:
			"Resize a Space, edit its playable mask and initial placements, and set startup Spaces.",
		text: knowledgeAuthoringSpaces,
	},
	{
		topic: "authoring-atmospheres",
		parent: "overview",
		description:
			"Atmosphere discovery, lighting definitions, Space assignment and guarded deletion.",
		text: knowledgeAuthoringAtmospheres,
	},
	{
		topic: "authoring-resources",
		parent: "overview",
		description: "Artwork discovery/import, Materials, Item lighting and resource deletion.",
		text: knowledgeAuthoringResources,
	},
	{
		topic: "authoring-translations",
		parent: "overview",
		description:
			"Export translations, patch missing entries, import complete languages and delete translations.",
		text: knowledgeAuthoringTranslations,
	},
	{
		topic: "authoring-notes",
		parent: "overview",
		description:
			"Discover Notes and update Markdown and links using the current project token.",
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
			"Space geometry, initial rooms and portable containers with separate Item/player routes.",
		text: knowledgeGameplaySpaces,
	},
	{
		topic: "gameplay-lines",
		parent: "gameplay",
		description: "Line inputs, immediate Production starts, paid Jobs and Intervals.",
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
			"Queries, local gates, fixed Production durations and named Condition recipes.",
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
		description: "Combined system designs and gameplay patterns.",
		text: knowledgePatterns,
	},
	{
		topic: "graph",
		parent: "overview",
		description:
			"Graph tool selection, counts and continuation, audits and tracing Item possibilities.",
		text: knowledgeGraph,
	},
	{
		topic: "board",
		parent: "overview",
		description: "Live Board admission, commands, runtime reads and typed proof recipes.",
		text: knowledgeBoard,
	},
] as const;

import { useTranslator } from "~/translation/ui/useTranslator";
import { useState } from "react";
import { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";

export namespace useEditorMcpSettingsController {
	export interface Props {
		readonly onConfigureFn: (configuration: EditorMcpConfigurationSchema.Type) => void;
		readonly overview?: EditorMcpOverviewSchema.Type;
	}

	export interface Output {
		readonly authtoken: string;
		readonly clearErrorFn: () => void;
		readonly error?: string;
		readonly ngrokDomain: string;
		readonly saveNgrokFn: () => void;
		readonly setAuthtokenFn: (value: string) => void;
		readonly setNgrokDomainFn: (value: string) => void;
	}
}

/** Owns unsaved MCP configuration drafts and their local validation. */
export const useEditorMcpSettingsController = ({
	onConfigureFn,
	overview,
}: useEditorMcpSettingsController.Props): useEditorMcpSettingsController.Output => {
	const translator = useTranslator();
	const [authtoken, setAuthtokenFn] = useState("");
	const [ngrokDomainDraft, setNgrokDomainDraftFn] = useState<string>();
	const [error, setErrorFn] = useState<string>();
	const ngrokDomain = ngrokDomainDraft ?? overview?.ngrokDomain ?? "";

	return {
		authtoken,
		clearErrorFn: () => setErrorFn(undefined),
		error,
		ngrokDomain,
		saveNgrokFn: () => {
			if (authtoken.trim() === "") {
				setErrorFn(translator.textFn("Paste an ngrok authtoken first."));
				return;
			}
			if (ngrokDomain.trim() === "") {
				setErrorFn(translator.textFn("Enter the assigned ngrok domain first."));
				return;
			}
			const ngrok = EditorMcpConfigurationSchema.safeParse({
				type: "ngrok",
				authtoken,
				domain: ngrokDomain,
			});
			if (!ngrok.success) {
				setErrorFn(
					translator.textFn("Enter the ngrok hostname without https:// or a path."),
				);
				return;
			}
			onConfigureFn(ngrok.data);
			setAuthtokenFn("");
			setNgrokDomainDraftFn(undefined);
		},
		setAuthtokenFn,
		setNgrokDomainFn: (value) => {
			setErrorFn(undefined);
			setNgrokDomainDraftFn(value);
		},
	};
};

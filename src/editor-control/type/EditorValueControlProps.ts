import type { ReactNode } from "react";

export interface EditorValueControlProps {
	readonly description?: ReactNode;
	readonly error?: string;
	readonly label: string;
	readonly required?: boolean;
}

export namespace EditorValueControlProps {
	export interface Named extends EditorValueControlProps {
		readonly name?: string;
		readonly onBlurFn?: () => void;
	}
}

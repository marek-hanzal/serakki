import type { ReactNode } from "react";

export interface StudioValueControlProps {
	readonly description?: ReactNode;
	readonly error?: string;
	readonly label: string;
	readonly required?: boolean;
}

export namespace StudioValueControlProps {
	export interface Named extends StudioValueControlProps {
		readonly name?: string;
		readonly onBlurFn?: () => void;
	}
}

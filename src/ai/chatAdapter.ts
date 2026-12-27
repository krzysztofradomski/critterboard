import type { Persona } from "@/personas";

export type ChatHistoryTurn = {
	role: "user" | "assistant";
	text: string;
};

export type ChatReplyParams = {
	persona: Persona;
	topic?: string;
	userText: string;
	history: ChatHistoryTurn[];
	/** The app language, which the reply is written in. */
	language: string;
	signal?: AbortSignal;
};

export interface ChatAdapter {
	streamReply(params: ChatReplyParams): AsyncIterable<string>;
	ready(): boolean;
}

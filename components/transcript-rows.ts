import type { LhViewMessage } from "@/src/core";

export function isSubagentSteer(message: LhViewMessage): boolean {
	return (message.metadata as { subagentResult?: unknown } | undefined)?.subagentResult != null;
}

/** Keep the latest learner turn and any live tail fully laid out. Background
 * deliveries and aborts carry teacher-facing text, not a new learner turn. */
export function newestLearnerTurnFrom(messages: readonly LhViewMessage[]): number {
	return messages.findLastIndex((message) => message.role === "user" && !isSubagentSteer(message)
		&& message.parts.some((part) => part.type === "text" || part.type === "image"));
}

/** The tutor's answer to the learner's latest submission on one problem: the
 *  box covers the transcript, so it shows this itself. Empty text = on its way. */
export function problemReply(messages: readonly LhViewMessage[], problem: { toolCallId: string; problemId?: string }, busy: boolean): { id: string; text: string } | undefined {
	const at = messages.findLastIndex(message => message.role === "user" && message.parts.some(part => {
		const data = part.data as { problemCallId?: string; problemId?: string } | undefined;
		return (part.type === "data-practice-thinking" && data?.problemCallId === problem.toolCallId)
			|| (part.type === "data-plugin-problem-submission" && !!problem.problemId && data?.problemId === problem.problemId);
	}));
	if (at < 0) return;
	const text = messages.slice(at + 1).filter(message => message.role === "assistant")
		.flatMap(message => message.parts).filter(part => part.type === "text" && part.text).map(part => part.text).join("\n\n");
	return text || busy ? { id: messages[at]!.id, text } : undefined;
}

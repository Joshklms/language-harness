import React from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { it } from "node:test";
import { renderWithInteractionLayers } from "./interaction-layer-render.tsx";
import { PracticeDock } from "../components/practice-dock.tsx";
import { problemReply } from "../components/transcript-rows.ts";
import type { LhViewMessage } from "../src/core";

const thinking = (id: string, problemCallId: string) => ({ id, role: "user", parts: [{ type: "data-practice-thinking", id: `pt_${id}`, data: { problemCallId, text: "La cuchara" } }] }) as LhViewMessage;
const tutor = (id: string, text: string) => ({ id, role: "assistant", parts: [{ type: "reasoning", text: "secret" }, { type: "text", text }] }) as LhViewMessage;

it("the box shows only the tutor's answer to the latest submission on this problem", () => {
	const problem = { toolCallId: "p1" };
	assert.equal(problemReply([tutor("a0", "Intro")], problem, true), undefined);
	assert.equal(problemReply([thinking("u0", "p0"), tutor("a0", "Old problem")], problem, false), undefined);
	const answered = [thinking("u1", "p1"), tutor("a1", "Not yet"), thinking("u2", "p1")];
	assert.deepEqual(problemReply(answered, problem, true), { id: "u2", text: "" });
	assert.equal(problemReply(answered, problem, false), undefined, "a failed turn leaves no stuck placeholder");
	assert.deepEqual(problemReply([...answered, tutor("a2", "Right")], problem, false), { id: "u2", text: "Right" });
});

it("the reply renders between the problem and the answer field", () => {
	const html = renderWithInteractionLayers(<PracticeDock problemCallId="p1" input={{ statement: "Statement" }} reply={{ id: "u2", text: "Tutor says right" }} expanded onExpand={() => {}} onSubmit={() => {}} />);
	assert.ok(html.indexOf("Statement") < html.indexOf("Tutor says right") && html.indexOf("Tutor says right") < html.indexOf("YOUR THINKING"));
});

it("a failed turn's message shows in the box, by the answer field", () => {
	const html = renderWithInteractionLayers(<PracticeDock problemCallId="p1" input={{ statement: "Statement" }} error={<p>Something went wrong</p>} expanded onExpand={() => {}} onSubmit={() => {}} />);
	assert.ok(html.indexOf("Statement") < html.indexOf("Something went wrong") && html.indexOf("Something went wrong") < html.indexOf("YOUR THINKING"));
});

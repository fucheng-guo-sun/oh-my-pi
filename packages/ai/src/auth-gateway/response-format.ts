/**
 * Structured output (`json_object` / `json_schema`) across the OpenAI wires.
 *
 * Chat Completions nests the schema (`response_format.json_schema.schema`)
 * while Responses keeps it inline (`text.format.schema`). Parsed gateway
 * requests carry the Chat Completions shape in `options.responseFormat`;
 * {@link withResponseFormat} writes it back in the upstream's own shape.
 */

import { isRecord } from "@oh-my-pi/pi-utils";
import type { Api, Model } from "../types";

type Payload = Record<string, unknown>;

/** Responses `text.format` in the Chat Completions `response_format` shape. Only `json_schema` differs. */
export function responseFormatFromTextFormat(format: unknown): unknown {
	if (!isRecord(format) || format.type !== "json_schema") return format;
	const { type, ...schema } = format;
	return { type, json_schema: schema };
}

/** Inverse of {@link responseFormatFromTextFormat}. */
function textFormatFromResponseFormat(format: unknown): unknown {
	if (!isRecord(format) || format.type !== "json_schema" || !isRecord(format.json_schema)) return format;
	return { ...format.json_schema, type: format.type };
}

function withTextFormat(payload: Payload, format: unknown): Payload {
	const text = isRecord(payload.text) ? payload.text : undefined;
	return { ...payload, text: { ...text, format: textFormatFromResponseFormat(format) } };
}

/** How each upstream API takes structured output. An API missing here cannot honor it. */
const ENCODERS: Partial<Record<Api, (payload: Payload, format: unknown) => Payload>> = {
	"openai-completions": (payload, format) => ({ ...payload, response_format: format }),
	"openai-responses": withTextFormat,
	"azure-openai-responses": withTextFormat,
	"openai-codex-responses": withTextFormat,
};

/**
 * The client's format when it asks for structured output (`json_object` /
 * `json_schema`), or `undefined` when absent or `{type:"text"}` (the default
 * every API already serves).
 */
export function structuredResponseFormat(responseFormat: unknown): unknown {
	return isRecord(responseFormat) && responseFormat.type === "text" ? undefined : responseFormat;
}

/** Whether `api` has a wire field for structured output. */
export function supportsResponseFormat(api: Api): boolean {
	return ENCODERS[api] !== undefined;
}

/** Copy of an upstream `payload` asking for `format`, or `undefined` when `api` cannot honor it. */
export function withResponseFormat(api: Api, payload: unknown, format: unknown): Payload | undefined {
	return ENCODERS[api]?.(isRecord(payload) ? payload : {}, format);
}

/** Rejection for a model whose API would return unconstrained text as a 200, so the caller can fall back on purpose. */
export function responseFormatUnsupported(model: Model<Api>): string {
	return `structured output (response_format / text.format) is not supported by ${model.provider}/${model.id} (${model.api}); put the schema in the prompt or force a tool call instead`;
}

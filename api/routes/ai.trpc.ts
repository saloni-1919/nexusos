import { z } from "zod";
import { createRouter, publicMutation, publicQuery } from "../middleware";
import { generateText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { getDb } from "../queries/connection";
import { unstructuredAnalyses } from "@db/schema";
import { eq, desc } from "drizzle-orm";

// AI provider setup — uses environment-configured endpoint
const provider = createOpenAICompatible({
  name: "nexus-ai",
  baseURL: process.env.AI_BASE_URL || "https://api.openai.com/v1",
  apiKey: process.env.AI_API_KEY || "",
});

const model = provider.languageModel(process.env.AI_MODEL || "gpt-4o-mini");

export const aiRouter = createRouter({
  analyze: publicMutation.input(z.object({
    text: z.string().min(1).max(50000),
    type: z.enum(["summary", "entities", "sentiment", "actions", "full"]).default("full"),
  })).mutation(async ({ input }) => {
    const prompts: Record<string, string> = {
      summary: `Provide a concise 3-sentence summary of the following text. Respond ONLY with the summary, no preamble.`,
      entities: `Extract all named entities (people, organizations, locations, products, dates) from the following text. Return as a JSON array of objects with keys: type, name, context. Respond with valid JSON only.`,
      sentiment: `Analyze the sentiment of the following text. Return a JSON object with: overall (positive|neutral|negative), score (-1 to 1), keyPhrases (array of strings that drove the sentiment). Respond with valid JSON only.`,
      actions: `Extract all action items, tasks, or commitments from the following text. Return as a JSON array of objects with: action, assignee (if mentioned), deadline (if mentioned), priority (high|medium|low). Respond with valid JSON only.`,
      full: `Analyze the following unstructured text and return a comprehensive JSON analysis with these exact keys:
- summary: a 2-3 sentence summary
- entities: array of {type, name, context}
- sentiment: {overall, score, keyPhrases}
- actions: array of {action, assignee, deadline, priority}
- topics: array of main topics/themes
- wordCount: total word count
- readingTime: estimated reading time in minutes

Respond with valid JSON only, no markdown formatting.`,
    };

    const systemPrompt = prompts[input.type] || prompts.full;
    const { text: result } = await generateText({
      model,
      system: systemPrompt,
      prompt: input.text,
      maxOutputTokens: 4000,
    });

    // Try to parse JSON for structured types
    let parsed: unknown = null;
    let raw = result.trim();
    // Strip markdown code fences if present
    if (raw.startsWith("\`\`\`json")) raw = raw.slice(7);
    if (raw.startsWith("\`\`\`")) raw = raw.slice(3);
    if (raw.endsWith("\`\`\`")) raw = raw.slice(0, -3);
    raw = raw.trim();

    if (input.type !== "summary") {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = { raw, parseError: true };
      }
    }

    // Save to DB
    const db = getDb();
    const id = crypto.randomUUID();
    await db.insert(unstructuredAnalyses).values({
      id,
      text: input.text.slice(0, 10000), // truncated for storage
      analysisType: input.type,
      result: parsed ?? raw,
    });

    return {
      id,
      type: input.type,
      result: parsed ?? raw,
      raw,
    };
  }),

  history: publicQuery.query(async () => {
    const db = getDb();
    const rows = await db.select().from(unstructuredAnalyses).orderBy(desc(unstructuredAnalyses.createdAt)).limit(50);
    return rows.map((r: any) => ({
      id: r.id,
      type: r.analysisType,
      textPreview: r.text.slice(0, 200) + (r.text.length > 200 ? "..." : ""),
      result: r.result,
      createdAt: r.createdAt.toISOString(),
    }));
  }),

  get: publicQuery.input(z.object({ id: z.string() })).query(async ({ input }) => {
    const db = getDb();
    const [row] = await db.select().from(unstructuredAnalyses).where(eq(unstructuredAnalyses.id, input.id)).limit(1);
    if (!row) throw new Error("Analysis not found");
    return {
      id: row.id,
      type: row.analysisType,
      text: row.text,
      result: row.result,
      createdAt: row.createdAt.toISOString(),
    };
  }),
});

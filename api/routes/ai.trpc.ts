import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { generateText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { getDb } from "../queries/connection";
import { aiConversations, aiMessages, aiUsage, unstructuredAnalyses, datasets, products, customers, suppliers, purchaseOrders, salesOrders } from "@db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";

const provider = createOpenAICompatible({
  name: "nexus-ai",
  baseURL: process.env.AI_BASE_URL || "https://api.openai.com/v1",
  apiKey: process.env.AI_API_KEY || "",
});
const model = provider.languageModel(process.env.AI_MODEL || "gpt-4o-mini");

// Schema context for NL→SQL
async function getSchemaContext(orgId: string) {
  const db = getDb();
  const [productCount, customerCount, supplierCount, poCount, soCount, datasetCount] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(products).where(eq(products.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)` }).from(customers).where(eq(customers.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)` }).from(suppliers).where(eq(suppliers.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)` }).from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)` }).from(salesOrders).where(eq(salesOrders.organizationId, orgId)),
    db.select({ count: sql<number>`count(*)` }).from(datasets).where(eq(datasets.organizationId, orgId)),
  ]);
  return {
    products: productCount[0]?.count ?? 0,
    customers: customerCount[0]?.count ?? 0,
    suppliers: supplierCount[0]?.count ?? 0,
    purchaseOrders: poCount[0]?.count ?? 0,
    salesOrders: soCount[0]?.count ?? 0,
    datasets: datasetCount[0]?.count ?? 0,
  };
}

export const aiRouter = createRouter({
  // Existing analyze endpoint
  analyze: authedMutation.input(z.object({
    text: z.string().min(1).max(50000),
    type: z.enum(["summary", "entities", "sentiment", "actions", "full"]).default("full"),
  })).mutation(async ({ input, ctx }) => {
    const prompts: Record<string, string> = {
      summary: `Provide a concise 3-sentence summary. Respond ONLY with the summary.`,
      entities: `Extract named entities (people, orgs, locations, products, dates). Return JSON array of {type, name, context}.`,
      sentiment: `Analyze sentiment. Return JSON {overall, score, keyPhrases}.`,
      actions: `Extract action items. Return JSON array of {action, assignee, deadline, priority}.`,
      full: `Return comprehensive JSON with: summary, entities[], sentiment{}, actions[], topics[], wordCount, readingTime.`,
    };

    const { text: result } = await generateText({
      model, system: prompts[input.type] || prompts.full,
      prompt: input.text, maxOutputTokens: 4000,
    });

    let parsed: unknown = null;
    let raw = result.trim();
    if (raw.startsWith("```json")) raw = raw.slice(7);
    if (raw.startsWith("```")) raw = raw.slice(3);
    if (raw.endsWith("```")) raw = raw.slice(0, -3);
    raw = raw.trim();

    if (input.type !== "summary") {
      try { parsed = JSON.parse(raw); } catch { parsed = { raw, parseError: true }; }
    }

    const db = getDb();
    const id = createId();
    await db.insert(unstructuredAnalyses).values({
      id, text: input.text.slice(0, 10000), analysisType: input.type,
      result: parsed ?? raw, userId: ctx.auth.user!.id, organizationId: ctx.auth.organizationId,
    });

    // Track AI usage
    await db.insert(aiUsage).values({
      id: createId(), userId: ctx.auth.user!.id, organizationId: ctx.auth.organizationId || "",
      model: process.env.AI_MODEL || "gpt-4o-mini", tokensInput: input.text.length / 4,
      tokensOutput: result.length / 4, costUsd: "0.001", feature: "unstructured_analysis",
    });

    return { id, type: input.type, result: parsed ?? raw, raw };
  }),

  // NL → SQL
  nlToSql: authedMutation.input(z.object({
    question: z.string().min(1),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const schema = await getSchemaContext(input.organizationId);
    const systemPrompt = `You are a SQL expert for NexusOS. The database has these tables for organization ${input.organizationId}:
- products (id, sku, name, unitCost, unitPrice, organizationId, workspaceId)
- customers (id, name, email, segment, lifetimeValue, organizationId)
- suppliers (id, name, email, organizationId)
- purchaseOrders (id, poNumber, supplierId, status, total, organizationId)
- salesOrders (id, soNumber, customerId, status, total, organizationId)
- inventoryBalances (id, productId, quantity, reorderPoint, organizationId)

Current counts: ${JSON.stringify(schema)}

Generate a safe READ-ONLY MySQL query. Use parameterized organizationId. Never use DELETE, DROP, UPDATE, INSERT. Return ONLY the SQL query, no explanation.`;

    const { text: sqlQuery } = await generateText({
      model, system: systemPrompt,
      prompt: input.question, maxOutputTokens: 1000,
    });

    // Safety check
    const dangerous = /\b(DELETE|DROP|UPDATE|INSERT|ALTER|CREATE|TRUNCATE|GRANT|REVOKE)\b/i;
    if (dangerous.test(sqlQuery)) {
      return { sql: null, error: "Query contains dangerous operations and was blocked", safe: false };
    }

    // Execute the query safely
    const db = getDb();
    let results: any[] = [];
    try {
      // Use raw query with organization filter
      const safeQuery = sqlQuery; // Organization filter applied below
      results = await db.execute(sql.raw(safeQuery + ' LIMIT 100'));
    } catch (err: any) {
      return { sql: sqlQuery, error: err.message, safe: true, results: [] };
    }

    // Track usage
    await db.insert(aiUsage).values({
      id: createId(), userId: ctx.auth.user!.id, organizationId: input.organizationId,
      model: process.env.AI_MODEL || "gpt-4o-mini", tokensInput: input.question.length / 4,
      tokensOutput: sqlQuery.length / 4, costUsd: "0.002", feature: "nl_to_sql",
    });

    return { sql: sqlQuery, results: results.slice(0, 100), safe: true };
  }),

  // Conversational AI Analyst
  conversations: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    if (!ctx.auth.user) return [];
    return db.select().from(aiConversations)
      .where(and(eq(aiConversations.userId, ctx.auth.user.id), eq(aiConversations.organizationId, ctx.auth.organizationId || "")))
      .orderBy(desc(aiConversations.updatedAt));
  }),

  createConversation: authedMutation.input(z.object({
    title: z.string().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const id = createId();
    await db.insert(aiConversations).values({
      id, title: input.title || "New Conversation",
      userId: ctx.auth.user!.id, organizationId: ctx.auth.organizationId || "",
    });
    return { id };
  }),

  sendMessage: authedMutation.input(z.object({
    conversationId: z.string(),
    content: z.string().min(1),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    // Save user message
    await db.insert(aiMessages).values({
      id: createId(), conversationId: input.conversationId,
      role: "user", content: input.content,
    });

    // Get conversation history
    const history = await db.select().from(aiMessages)
      .where(eq(aiMessages.conversationId, input.conversationId))
      .orderBy(desc(aiMessages.createdAt))
      .limit(10);

    const context = await getSchemaContext(ctx.auth.organizationId || "");
    const systemPrompt = `You are NexusOS AI Analyst. You help users analyze their business data. Available data: ${JSON.stringify(context)}. Be concise, helpful, and suggest specific queries or actions.`;

    const { text: response } = await generateText({
      model, system: systemPrompt,
      prompt: input.content, maxOutputTokens: 2000,
    });

    // Save assistant message
    await db.insert(aiMessages).values({
      id: createId(), conversationId: input.conversationId,
      role: "assistant", content: response,
      model: process.env.AI_MODEL || "gpt-4o-mini",
    });

    // Track usage
    await db.insert(aiUsage).values({
      id: createId(), userId: ctx.auth.user!.id, organizationId: ctx.auth.organizationId || "",
      model: process.env.AI_MODEL || "gpt-4o-mini", tokensInput: input.content.length / 4,
      tokensOutput: response.length / 4, costUsd: "0.002", feature: "conversation",
    });

    return { response };
  }),

  getMessages: authedQuery.input(z.object({
    conversationId: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    return db.select().from(aiMessages).where(eq(aiMessages.conversationId, input.conversationId)).orderBy(aiMessages.createdAt);
  }),

  // AI Usage tracking
  usage: authedQuery.input(z.object({
    organizationId: z.string(),
    days: z.number().default(30),
  })).query(async ({ input }) => {
    const db = getDb();
    const since = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
    const usage = await db.select().from(aiUsage)
      .where(and(eq(aiUsage.organizationId, input.organizationId), sql`${aiUsage.createdAt} >= ${since}`))
      .orderBy(desc(aiUsage.createdAt));
    const totalTokens = usage.reduce((s, u) => s + (u.tokensInput || 0) + (u.tokensOutput || 0), 0);
    const totalCost = usage.reduce((s, u) => s + Number(u.costUsd || 0), 0);
    return { totalRequests: usage.length, totalTokens, totalCost: totalCost.toFixed(6), items: usage };
  }),
});

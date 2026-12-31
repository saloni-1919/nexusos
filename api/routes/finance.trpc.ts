import { z } from "zod";
import { createRouter, authedQuery, authedMutation } from "../middleware";
import { getDb } from "../queries/connection";
import { chartOfAccounts, journalEntries, journalLines, purchaseOrders, salesOrders } from "@db/schema";
import { eq, and, desc, sql, gte, lte } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import { TRPCError } from "@trpc/server";
import { assertOrganizationMember } from "../services/tenant";

async function getAuthorizedJournalEntry(id: string, userId: string) {
  const [entry] = await getDb().select().from(journalEntries).where(eq(journalEntries.id, id)).limit(1);
  if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "Journal entry not found" });
  await assertOrganizationMember(userId, entry.organizationId);
  return entry;
}

export const financeRouter = createRouter({
  // Chart of Accounts
  chartOfAccounts: authedQuery.input(z.object({
    organizationId: z.string(),
    type: z.enum(["asset", "liability", "equity", "revenue", "expense"]).optional(),
  })).query(async ({ input }) => {
    const db = getDb();
    const query = db.select().from(chartOfAccounts).where(eq(chartOfAccounts.organizationId, input.organizationId));
    const all = await query.orderBy(chartOfAccounts.code);
    if (input.type) return all.filter(a => a.type === input.type);
    return all;
  }),

  createAccount: authedMutation.input(z.object({
    code: z.string().min(1),
    name: z.string().min(1),
    type: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
    subType: z.string().optional(),
    parentId: z.string().optional(),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    if (input.parentId) {
      const [parent] = await db.select({ id: chartOfAccounts.id }).from(chartOfAccounts).where(and(
        eq(chartOfAccounts.id, input.parentId), eq(chartOfAccounts.organizationId, input.organizationId),
      )).limit(1);
      if (!parent) throw new TRPCError({ code: "BAD_REQUEST", message: "Parent account is not in this organization" });
    }
    const id = createId();
    await db.insert(chartOfAccounts).values({ id, ...input });
    return { id };
  }),

  // Journal Entries
  journalEntries: authedQuery.input(z.object({
    organizationId: z.string(),
    period: z.string().optional(), // YYYY-MM
    limit: z.number().default(50),
  })).query(async ({ input }) => {
    const db = getDb();
    let all = await db.select().from(journalEntries)
      .where(eq(journalEntries.organizationId, input.organizationId))
      .orderBy(desc(journalEntries.date))
      .limit(input.limit);
    if (input.period) all = all.filter(j => j.period === input.period);
    return all;
  }),

  getJournalEntry: authedQuery.input(z.object({
    id: z.string(),
  })).query(async ({ input, ctx }) => {
    const db = getDb();
    const entry = await getAuthorizedJournalEntry(input.id, ctx.auth.user!.id);
    const lines = await db.select().from(journalLines).where(eq(journalLines.journalEntryId, input.id));
    const accounts = await db.select().from(chartOfAccounts).where(eq(chartOfAccounts.organizationId, entry.organizationId));
    return { entry, lines: lines.map(l => ({ ...l, account: accounts.find(a => a.id === l.accountId) })) };
  }),

  createJournalEntry: authedMutation.input(z.object({
    entryNumber: z.string().min(1),
    date: z.string(),
    description: z.string().optional(),
    period: z.string(),
    lines: z.array(z.object({
      accountId: z.string(),
      debit: z.number().default(0),
      credit: z.number().default(0),
      description: z.string().optional(),
    })).min(2),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const totalDebit = input.lines.reduce((sum, l) => sum + l.debit, 0);
    const totalCredit = input.lines.reduce((sum, l) => sum + l.credit, 0);
    if (Math.abs(totalDebit - totalCredit) > 0.001) throw new Error("Journal entry must balance");
    await assertOrganizationMember(ctx.auth.user!.id, input.organizationId);
    for (const line of input.lines) {
      const [account] = await db.select({ id: chartOfAccounts.id }).from(chartOfAccounts).where(and(
        eq(chartOfAccounts.id, line.accountId), eq(chartOfAccounts.organizationId, input.organizationId),
      )).limit(1);
      if (!account) throw new TRPCError({ code: "BAD_REQUEST", message: "An account is not in this organization" });
    }

    const id = createId();
    await db.transaction(async (tx) => {
      await tx.insert(journalEntries).values({
        id, entryNumber: input.entryNumber, date: new Date(input.date),
        description: input.description, period: input.period,
        totalDebit: String(totalDebit), totalCredit: String(totalCredit),
        organizationId: input.organizationId, createdBy: ctx.auth.user!.id,
      });
      for (const line of input.lines) {
        await tx.insert(journalLines).values({
          id: createId(), journalEntryId: id, accountId: line.accountId,
          debit: String(line.debit), credit: String(line.credit),
          description: line.description,
        });
      }
    });
    return { id };
  }),

  postJournalEntry: authedMutation.input(z.object({
    id: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    await getAuthorizedJournalEntry(input.id, ctx.auth.user!.id);
    await db.update(journalEntries).set({
      isPosted: true, postedAt: new Date(), postedBy: ctx.auth.user!.id,
    }).where(eq(journalEntries.id, input.id));
    return { ok: true };
  }),

  // Financial Statements
  trialBalance: authedQuery.input(z.object({
    organizationId: z.string(),
    period: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const accounts = await db.select().from(chartOfAccounts).where(eq(chartOfAccounts.organizationId, input.organizationId));
    const entries = await db.select().from(journalEntries).where(
      and(eq(journalEntries.organizationId, input.organizationId), eq(journalEntries.period, input.period), eq(journalEntries.isPosted, true))
    );
    const entryIds = entries.map(e => e.id);
    const lines = entryIds.length > 0 
      ? await db.select().from(journalLines).where(sql`${journalLines.journalEntryId} IN (${entryIds.join(",")})`)
      : [];

    const balances = accounts.map(a => {
      const accountLines = lines.filter(l => l.accountId === a.id);
      const debit = accountLines.reduce((sum, l) => sum + Number(l.debit), 0);
      const credit = accountLines.reduce((sum, l) => sum + Number(l.credit), 0);
      let balance = 0;
      if (a.type === "asset" || a.type === "expense") balance = debit - credit;
      else balance = credit - debit;
      return { account: a, debit, credit, balance };
    });

    return { period: input.period, accounts: balances, totalDebit: balances.reduce((s, b) => s + b.debit, 0), totalCredit: balances.reduce((s, b) => s + b.credit, 0) };
  }),

  profitAndLoss: authedQuery.input(z.object({
    organizationId: z.string(),
    fromPeriod: z.string(),
    toPeriod: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const accounts = await db.select().from(chartOfAccounts).where(
      and(eq(chartOfAccounts.organizationId, input.organizationId), sql`${chartOfAccounts.type} IN ('revenue', 'expense')`)
    );
    const entries = await db.select().from(journalEntries).where(
      and(eq(journalEntries.organizationId, input.organizationId), eq(journalEntries.isPosted, true), gte(journalEntries.period, input.fromPeriod), lte(journalEntries.period, input.toPeriod))
    );
    const entryIds = entries.map(e => e.id);
    const lines = entryIds.length > 0
      ? await db.select().from(journalLines).where(sql`${journalLines.journalEntryId} IN (${entryIds.join(",")})`)
      : [];

    let revenue = 0, expenses = 0;
    const details: { account: (typeof accounts)[number]; amount: number }[] = [];
    for (const a of accounts) {
      const accountLines = lines.filter(l => l.accountId === a.id);
      const debit = accountLines.reduce((sum, l) => sum + Number(l.debit), 0);
      const credit = accountLines.reduce((sum, l) => sum + Number(l.credit), 0);
      let amount = 0;
      if (a.type === "revenue") { amount = credit - debit; revenue += amount; }
      else { amount = debit - credit; expenses += amount; }
      if (amount !== 0) details.push({ account: a, amount });
    }

    return { revenue, expenses, netIncome: revenue - expenses, details };
  }),

  balanceSheet: authedQuery.input(z.object({
    organizationId: z.string(),
    asOfPeriod: z.string(),
  })).query(async ({ input }) => {
    const db = getDb();
    const accounts = await db.select().from(chartOfAccounts).where(
      and(eq(chartOfAccounts.organizationId, input.organizationId), sql`${chartOfAccounts.type} IN ('asset', 'liability', 'equity')`)
    );
    const entries = await db.select().from(journalEntries).where(
      and(eq(journalEntries.organizationId, input.organizationId), eq(journalEntries.isPosted, true), lte(journalEntries.period, input.asOfPeriod))
    );
    const entryIds = entries.map(e => e.id);
    const lines = entryIds.length > 0
      ? await db.select().from(journalLines).where(sql`${journalLines.journalEntryId} IN (${entryIds.join(",")})`)
      : [];

    let assets = 0, liabilities = 0, equity = 0;
    const details: { account: (typeof accounts)[number]; amount: number }[] = [];
    for (const a of accounts) {
      const accountLines = lines.filter(l => l.accountId === a.id);
      const debit = accountLines.reduce((sum, l) => sum + Number(l.debit), 0);
      const credit = accountLines.reduce((sum, l) => sum + Number(l.credit), 0);
      let amount = 0;
      if (a.type === "asset") { amount = debit - credit; assets += amount; }
      else if (a.type === "liability") { amount = credit - debit; liabilities += amount; }
      else { amount = credit - debit; equity += amount; }
      if (amount !== 0) details.push({ account: a, amount });
    }

    return { assets, liabilities, equity, totalLiabilitiesAndEquity: liabilities + equity, details, balanced: Math.abs(assets - (liabilities + equity)) < 0.01 };
  }),

  // Auto-generate from transactions
  generateFromPO: authedMutation.input(z.object({
    purchaseOrderId: z.string(),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, input.purchaseOrderId)).limit(1);
    if (!po) throw new TRPCError({ code: "NOT_FOUND", message: "PO not found" });
    if (po.organizationId !== input.organizationId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Purchase order is not in this organization" });
    }

    const period = new Date().toISOString().slice(0, 7);
    const id = createId();
    const expenseAccount = await db.select().from(chartOfAccounts).where(
      and(eq(chartOfAccounts.organizationId, input.organizationId), eq(chartOfAccounts.type, "expense"))
    ).limit(1);
    const apAccount = await db.select().from(chartOfAccounts).where(
      and(eq(chartOfAccounts.organizationId, input.organizationId), eq(chartOfAccounts.type, "liability"))
    ).limit(1);

    if (!expenseAccount.length || !apAccount.length) throw new Error("Required accounts not configured");

    await db.transaction(async (tx) => {
      await tx.insert(journalEntries).values({
        id, entryNumber: `JE-PO-${po.poNumber}`, date: new Date(),
        description: `Purchase order ${po.poNumber}`, period,
        referenceType: "purchase_order", referenceId: po.id,
        totalDebit: po.total, totalCredit: po.total,
        organizationId: input.organizationId, createdBy: ctx.auth.user!.id,
      });
      await tx.insert(journalLines).values([
        { id: createId(), journalEntryId: id, accountId: expenseAccount[0].id, debit: po.total, credit: "0", description: `Inventory purchase` },
        { id: createId(), journalEntryId: id, accountId: apAccount[0].id, debit: "0", credit: po.total, description: `Accounts payable` },
      ]);
    });
    return { id };
  }),

  generateFromSO: authedMutation.input(z.object({
    salesOrderId: z.string(),
    organizationId: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db = getDb();
    const [so] = await db.select().from(salesOrders).where(eq(salesOrders.id, input.salesOrderId)).limit(1);
    if (!so) throw new TRPCError({ code: "NOT_FOUND", message: "SO not found" });
    if (so.organizationId !== input.organizationId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Sales order is not in this organization" });
    }

    const period = new Date().toISOString().slice(0, 7);
    const id = createId();
    const revenueAccount = await db.select().from(chartOfAccounts).where(
      and(eq(chartOfAccounts.organizationId, input.organizationId), eq(chartOfAccounts.type, "revenue"))
    ).limit(1);
    const arAccount = await db.select().from(chartOfAccounts).where(
      and(eq(chartOfAccounts.organizationId, input.organizationId), eq(chartOfAccounts.type, "asset"))
    ).limit(1);

    if (!revenueAccount.length || !arAccount.length) throw new Error("Required accounts not configured");

    await db.transaction(async (tx) => {
      await tx.insert(journalEntries).values({
        id, entryNumber: `JE-SO-${so.soNumber}`, date: new Date(),
        description: `Sales order ${so.soNumber}`, period,
        referenceType: "sales_order", referenceId: so.id,
        totalDebit: so.total, totalCredit: so.total,
        organizationId: input.organizationId, createdBy: ctx.auth.user!.id,
      });
      await tx.insert(journalLines).values([
        { id: createId(), journalEntryId: id, accountId: arAccount[0].id, debit: so.total, credit: "0", description: `Accounts receivable` },
        { id: createId(), journalEntryId: id, accountId: revenueAccount[0].id, debit: "0", credit: so.total, description: `Sales revenue` },
      ]);
    });
    return { id };
  }),
});

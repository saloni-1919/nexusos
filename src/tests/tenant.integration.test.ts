import { beforeAll, describe, expect, it } from "vitest";

const API = "http://localhost:3000/api";
const runIntegration = process.env.RUN_API_INTEGRATION === "true";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const password = "NexusOS-Tenant-Test!";

interface Registration {
  user: { id: string; email: string };
  organization: { organizationId: string; workspaceId: string };
}
interface Login { session: { token: string } }
interface Tenant {
  registration: Registration;
  token: string;
  organizationId: string;
  workspaceId: string;
}
interface TrpcEnvelope<T> { result: { data: { json: T } } }

async function json<T>(response: Response): Promise<T> {
  return await response.json() as T;
}

async function registerTenant(label: string): Promise<Tenant> {
  const email = `${label}-${runId}@example.com`;
  const registrationResponse = await fetch(`${API}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name: `${label} owner`, organizationName: `${label} ${runId}` }),
  });
  expect(registrationResponse.status).toBe(201);
  const registration = await json<Registration>(registrationResponse);
  const loginResponse = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(loginResponse.status).toBe(200);
  const login = await json<Login>(loginResponse);
  return {
    registration,
    token: login.session.token,
    organizationId: registration.organization.organizationId,
    workspaceId: registration.organization.workspaceId,
  };
}

function callTrpc(
  tenant: Tenant,
  procedure: string,
  input?: unknown,
  method: "query" | "mutation" = "query",
  organizationId = tenant.organizationId,
) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${tenant.token}`,
    "X-Organization-Id": organizationId,
  };
  if (method === "query") {
    const query = input === undefined ? "" : `?input=${encodeURIComponent(JSON.stringify({ json: input }))}`;
    return fetch(`${API}/trpc/${procedure}${query}`, { headers });
  }
  return fetch(`${API}/trpc/${procedure}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
}

async function success<T>(response: Response): Promise<T> {
  if (response.status !== 200) {
    const body = await response.text();
    throw new Error(`Expected 200, received ${response.status}: ${body}`);
  }
  const envelope = await json<TrpcEnvelope<T>>(response);
  return envelope.result.data.json;
}

async function denied(response: Response) {
  if (![403, 404].includes(response.status)) {
    const body = await response.text();
    throw new Error(`Expected 403 or 404, received ${response.status}: ${body}`);
  }
}

describe.skipIf(!runIntegration).sequential("cross-tenant business module acceptance", () => {
  let a: Tenant;
  let b: Tenant;
  let dashboardId: string;
  let pipelineId: string;
  let departmentId: string;
  let employeeId: string;
  let projectId: string;
  let taskId: string;
  let workflowId: string;
  let notificationId: string;
  let invitationId: string;
  let invitationToken: string;
  let conversationId: string;
  let categoryId: string;
  let productId: string;
  let supplierId: string;
  let customerId: string;
  let salesOrderId: string;
  let purchaseOrderId: string;
  let assetAccountId: string;
  let equityAccountId: string;
  let journalEntryId: string;
  let connectionId: string;
  let datasetId: string;

  beforeAll(async () => {
    [a, b] = await Promise.all([registerTenant("tenant-a"), registerTenant("tenant-b")]);

    dashboardId = (await success<{ id: string }>(await callTrpc(a, "bi.create", {
      name: `Executive dashboard ${runId}`, organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;

    const definition = {
      nodes: [
        { id: "source", type: "source", position: { x: 0, y: 0 }, config: { source: "sales" } },
        { id: "output", type: "output", position: { x: 240, y: 0 }, config: { limit: 50 } },
      ],
      edges: [{ id: "edge", source: "source", target: "output" }],
    };
    pipelineId = (await success<{ id: string }>(await callTrpc(a, "transformation.create", {
      name: `Sales transformation ${runId}`, definition, organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;

    departmentId = (await success<{ id: string }>(await callTrpc(a, "hr.createDepartment", {
      name: "Operations", organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
    employeeId = (await success<{ id: string }>(await callTrpc(a, "hr.createEmployee", {
      name: "Alex Owner", email: `employee-${runId}@example.com`, jobTitle: "Operations Lead",
      departmentId, organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
    projectId = (await success<{ id: string }>(await callTrpc(a, "hr.createProject", {
      name: "Warehouse rollout", organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
    taskId = (await success<{ id: string }>(await callTrpc(a, "hr.createTask", {
      projectId, title: "Verify inventory", assigneeId: employeeId,
    }, "mutation"))).id;

    workflowId = (await success<{ id: string }>(await callTrpc(a, "workflow.create", {
      name: "Manual review", definition: { steps: [] }, trigger: "manual",
      organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;

    notificationId = (await success<{ id: string }>(await callTrpc(a, "notification.create", {
      userId: a.registration.user.id, organizationId: a.organizationId,
      type: "info", category: "test", title: "Tenant A notification",
    }, "mutation"))).id;

    const invitation = await success<{ id: string; inviteUrl: string; deliveryStatus: string }>(await callTrpc(a, "email.createInvitation", {
      organizationId: a.organizationId, email: `invitee-${runId}@example.com`,
      roleId: "role-employee", origin: "http://localhost:3000",
    }, "mutation"));
    invitationId = invitation.id;
    invitationToken = new URL(invitation.inviteUrl).searchParams.get("invite")!;
    // The non-production file transport accepts mail locally; this is not SendGrid delivery.
    expect(invitation.deliveryStatus).toBe("sent");

    conversationId = (await success<{ id: string }>(await callTrpc(a, "ai.createConversation", {
      title: "Tenant A analysis",
    }, "mutation"))).id;

    categoryId = (await success<{ id: string }>(await callTrpc(a, "product.createCategory", {
      name: "Hardware", organizationId: a.organizationId,
    }, "mutation"))).id;
    productId = (await success<{ id: string }>(await callTrpc(a, "product.create", {
      sku: `SKU-${runId}`, name: "Tenant A product", categoryId,
      unitCost: 10, unitPrice: 20, organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
    supplierId = (await success<{ id: string }>(await callTrpc(a, "supplier.create", {
      name: "Tenant A supplier", organizationId: a.organizationId,
    }, "mutation"))).id;
    customerId = (await success<{ id: string }>(await callTrpc(a, "customer.create", {
      name: "Tenant A customer", organizationId: a.organizationId,
    }, "mutation"))).id;
    salesOrderId = (await success<{ id: string }>(await callTrpc(a, "customer.createSalesOrder", {
      soNumber: `SO-${runId}`, customerId, items: [{ productId, quantity: 1, unitPrice: 20, discount: 0 }],
      organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
    purchaseOrderId = (await success<{ id: string }>(await callTrpc(a, "order.create", {
      poNumber: `PO-${runId}`, supplierId, items: [{ productId, quantity: 2, unitPrice: 10 }],
      organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;

    assetAccountId = (await success<{ id: string }>(await callTrpc(a, "finance.createAccount", {
      code: "1000", name: "Cash", type: "asset", organizationId: a.organizationId,
    }, "mutation"))).id;
    equityAccountId = (await success<{ id: string }>(await callTrpc(a, "finance.createAccount", {
      code: "3000", name: "Owner equity", type: "equity", organizationId: a.organizationId,
    }, "mutation"))).id;
    journalEntryId = (await success<{ id: string }>(await callTrpc(a, "finance.createJournalEntry", {
      entryNumber: `JE-${runId}`, date: "2026-12-30", period: "2026-12",
      lines: [
        { accountId: assetAccountId, debit: 100, credit: 0 },
        { accountId: equityAccountId, debit: 0, credit: 100 },
      ], organizationId: a.organizationId,
    }, "mutation"))).id;

    connectionId = (await success<{ id: string }>(await callTrpc(a, "data.createConnection", {
      name: "Tenant A data", type: "json", config: { url: "https://example.com/data.json" },
      organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
    datasetId = (await success<{ id: string }>(await callTrpc(a, "data.createDataset", {
      name: "Tenant A dataset", sourceType: "file", sourceId: connectionId,
      organizationId: a.organizationId, workspaceId: a.workspaceId,
    }, "mutation"))).id;
  }, 60_000);

  it("enforces the central organization-input guard across legacy reads", async () => {
    const calls = [
      callTrpc(b, "product.list", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "supplier.list", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "customer.list", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "order.list", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "finance.chartOfAccounts", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "dashboard.overview", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "analytics.sales", { organizationId: a.organizationId }, "query", b.organizationId),
      callTrpc(b, "data.datasets", { organizationId: a.organizationId }, "query", b.organizationId),
    ];
    for (const response of await Promise.all(calls)) await denied(response);
  });

  it("supports BI persistence and blocks cross-tenant reads and mutations", async () => {
    const updated = await success<{ ok: boolean }>(await callTrpc(a, "bi.update", {
      id: dashboardId, description: "Verified against the live database",
      layout: { widgets: [], filters: { search: "" } },
    }, "mutation"));
    expect(updated.ok).toBe(true);
    const dashboard = await success<{ id: string; description: string }>(await callTrpc(a, "bi.get", { id: dashboardId }));
    expect(dashboard.description).toBe("Verified against the live database");

    await denied(await callTrpc(b, "bi.get", { id: dashboardId }));
    await denied(await callTrpc(b, "bi.update", { id: dashboardId, name: "Tenant B overwrite" }, "mutation"));
    await denied(await callTrpc(b, "bi.remove", { id: dashboardId }, "mutation"));
    await denied(await callTrpc(a, "bi.create", {
      name: "Cross-workspace dashboard", organizationId: a.organizationId, workspaceId: b.workspaceId,
    }, "mutation"));
    const retained = await success<{ id: string }>(await callTrpc(a, "bi.get", { id: dashboardId }));
    expect(retained.id).toBe(dashboardId);
  });

  it("executes ETL pipelines and blocks foreign pipeline access", async () => {
    const execution = await success<{ status: string }>(await callTrpc(a, "transformation.execute", { id: pipelineId }, "mutation"));
    expect(execution.status).toBe("completed");
    const history = await success<Array<{ status: string }>>(await callTrpc(a, "transformation.executions", { pipelineId }));
    expect(history[0]?.status).toBe("completed");

    await denied(await callTrpc(b, "transformation.get", { id: pipelineId }));
    await denied(await callTrpc(b, "transformation.update", { id: pipelineId, name: "Tenant B pipeline" }, "mutation"));
    await denied(await callTrpc(b, "transformation.execute", { id: pipelineId }, "mutation"));
    await denied(await callTrpc(b, "transformation.executions", { pipelineId }));
    await denied(await callTrpc(a, "transformation.create", {
      name: "Cross-workspace pipeline", definition: { nodes: [], edges: [] },
      organizationId: a.organizationId, workspaceId: b.workspaceId,
    }, "mutation"));
  });

  it("persists HR and Kanban data while blocking foreign employee, project, and task changes", async () => {
    const moved = await success<{ ok: boolean }>(await callTrpc(a, "hr.moveTask", { id: taskId, status: "in_progress" }, "mutation"));
    expect(moved.ok).toBe(true);
    const tasks = await success<Array<{ id: string; status: string }>>(await callTrpc(a, "hr.tasks", { projectId }));
    expect(tasks.find((task) => task.id === taskId)?.status).toBe("in_progress");

    await denied(await callTrpc(b, "hr.updateEmployee", { id: employeeId, jobTitle: "Tenant B title" }, "mutation"));
    await denied(await callTrpc(b, "hr.removeEmployee", { id: employeeId }, "mutation"));
    await denied(await callTrpc(b, "hr.updateProject", { id: projectId, name: "Tenant B project" }, "mutation"));
    await denied(await callTrpc(b, "hr.tasks", { projectId }));
    await denied(await callTrpc(b, "hr.moveTask", { id: taskId, status: "done" }, "mutation"));
    await denied(await callTrpc(b, "hr.removeTask", { id: taskId }, "mutation"));
  });

  it("runs and records authorized workflows but rejects foreign execution and history", async () => {
    const execution = await success<{ executionId: string; status: string }>(await callTrpc(a, "workflow.execute", { id: workflowId, input: { test: true }, idempotencyKey: `tenant-${runId}` }, "mutation"));
    expect(execution.executionId).toBeTruthy();
    let history: Array<{ status: string; output: { simulated: boolean } }> = [];
    for (let attempt = 0; attempt < 30; attempt += 1) {
      history = await success<Array<{ status: string; output: { simulated: boolean } }>>(await callTrpc(a, "workflow.executions", { workflowId }));
      if (history[0]?.status === "completed") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(history[0]?.status).toBe("completed");
    expect(history[0]?.output.simulated).toBe(false);

    await denied(await callTrpc(b, "workflow.get", { id: workflowId }));
    await denied(await callTrpc(b, "workflow.update", { id: workflowId, name: "Tenant B workflow" }, "mutation"));
    await denied(await callTrpc(b, "workflow.execute", { id: workflowId }, "mutation"));
    await denied(await callTrpc(b, "workflow.executions", { workflowId }));
    await denied(await callTrpc(b, "workflow.cancelExecution", { executionId: execution.executionId }, "mutation"));
    await denied(await callTrpc(b, "workflow.retryExecution", { executionId: execution.executionId }, "mutation"));
    await denied(await callTrpc(b, "workflow.executionSteps", { executionId: execution.executionId }));
  });

  it("keeps notifications and email invitations isolated", async () => {
    await denied(await callTrpc(b, "notification.markRead", { id: notificationId }, "mutation"));
    const unread = await success<{ count: number }>(await callTrpc(a, "notification.unreadCount"));
    expect(unread.count).toBeGreaterThan(0);
    const read = await success<{ ok: boolean }>(await callTrpc(a, "notification.markRead", { id: notificationId }, "mutation"));
    expect(read.ok).toBe(true);

    await denied(await callTrpc(b, "email.invitations", { organizationId: a.organizationId }));
    await denied(await callTrpc(b, "email.deliveries", { organizationId: a.organizationId }));
    await denied(await callTrpc(b, "email.acceptInvitation", { token: invitationToken }, "mutation"));
    const invitations = await success<Array<{ id: string; acceptedAt: string | null }>>(await callTrpc(a, "email.invitations", { organizationId: a.organizationId }));
    expect(invitations.find((item) => item.id === invitationId)?.acceptedAt).toBeNull();
  });

  it("blocks cross-user AI conversations and non-admin operational access", async () => {
    const messages = await success<unknown[]>(await callTrpc(a, "ai.getMessages", { conversationId }));
    expect(messages).toEqual([]);
    await denied(await callTrpc(b, "ai.getMessages", { conversationId }));
    await denied(await callTrpc(b, "ai.sendMessage", { conversationId, content: "Unauthorized message" }, "mutation"));
    await denied(await callTrpc(b, "ai.usage", { organizationId: a.organizationId, days: 30 }));
    await denied(await callTrpc(b, "admin.overview"));
    await denied(await callTrpc(b, "admin.users", { limit: 10 }));
  });

  it("blocks direct-ID ERP reads and mutations", async () => {
    await denied(await callTrpc(b, "product.get", { id: productId }));
    await denied(await callTrpc(b, "product.update", { id: productId, name: "Tenant B product" }, "mutation"));
    await denied(await callTrpc(b, "product.archive", { id: productId }, "mutation"));
    await denied(await callTrpc(b, "supplier.get", { id: supplierId }));
    await denied(await callTrpc(b, "supplier.update", { id: supplierId, name: "Tenant B supplier" }, "mutation"));
    await denied(await callTrpc(b, "supplier.delete", { id: supplierId }, "mutation"));
    await denied(await callTrpc(b, "customer.get", { id: customerId }));
    await denied(await callTrpc(b, "customer.update", { id: customerId, name: "Tenant B customer" }, "mutation"));
    await denied(await callTrpc(b, "customer.getSalesOrder", { id: salesOrderId }));
    await denied(await callTrpc(b, "customer.updateSalesStatus", { id: salesOrderId, status: "cancelled" }, "mutation"));
    await denied(await callTrpc(b, "order.get", { id: purchaseOrderId }));
    await denied(await callTrpc(b, "order.updateStatus", { id: purchaseOrderId, status: "cancelled" }, "mutation"));

    const product = await success<{ product: { name: string } }>(await callTrpc(a, "product.get", { id: productId }));
    const supplier = await success<{ supplier: { name: string } }>(await callTrpc(a, "supplier.get", { id: supplierId }));
    const customer = await success<{ customer: { name: string } }>(await callTrpc(a, "customer.get", { id: customerId }));
    expect(product.product.name).toBe("Tenant A product");
    expect(supplier.supplier.name).toBe("Tenant A supplier");
    expect(customer.customer.name).toBe("Tenant A customer");
  });

  it("blocks cross-tenant journal entries, data connections, and datasets", async () => {
    await denied(await callTrpc(b, "finance.getJournalEntry", { id: journalEntryId }));
    await denied(await callTrpc(b, "finance.postJournalEntry", { id: journalEntryId }, "mutation"));
    await denied(await callTrpc(b, "finance.generateFromPO", { purchaseOrderId, organizationId: b.organizationId }, "mutation"));
    await denied(await callTrpc(b, "data.testConnection", { id: connectionId }, "mutation"));
    await denied(await callTrpc(b, "data.updateConnection", { id: connectionId, refreshEnabled: true }, "mutation"));
    await denied(await callTrpc(b, "data.refreshConnection", { id: connectionId, datasetId }, "mutation"));
    await denied(await callTrpc(b, "data.ingestionHistory", { connectionId }));
    await denied(await callTrpc(b, "data.deleteConnection", { id: connectionId }, "mutation"));
    await denied(await callTrpc(b, "data.getDataset", { id: datasetId }));
    await denied(await callTrpc(b, "data.datasetPreview", { id: datasetId }));
    await denied(await callTrpc(b, "data.datasetVersions", { id: datasetId }));
    await denied(await callTrpc(b, "data.updateDataset", { id: datasetId, name: "Tenant B dataset" }, "mutation"));
    await denied(await callTrpc(b, "data.deleteDataset", { id: datasetId }, "mutation"));

    const entry = await success<{ entry: { id: string } }>(await callTrpc(a, "finance.getJournalEntry", { id: journalEntryId }));
    const dataset = await success<{ id: string; name: string }>(await callTrpc(a, "data.getDataset", { id: datasetId }));
    expect(entry.entry.id).toBe(journalEntryId);
    expect(dataset.name).toBe("Tenant A dataset");
  });
});

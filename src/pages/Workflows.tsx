import { useState } from "react";
import { trpc, type RouterOutputs } from "@/providers/trpc";

type Workflow = RouterOutputs["workflow"]["list"][number];
type WorkflowTrigger =
  "manual" | "scheduled" | "event" | "webhook" | "threshold";
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Play, Pause, GitBranch, CheckCircle, Zap } from "lucide-react";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
function formatDate(value: Date | string | null) {
  return value ? dateFormatter.format(new Date(value)) : "—";
}

export default function Workflows() {
  const { organizationId, workspaceId } = useAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<Workflow | null>(
    null,
  );

  const utils = trpc.useUtils();
  const { data: workflows } = trpc.workflow.list.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId },
  );

  const { data: workflowDetail, isLoading: detailLoading } =
    trpc.workflow.get.useQuery(
      { id: selectedWorkflow?.id || "" },
      { enabled: detailOpen && !!selectedWorkflow, refetchInterval: detailOpen ? 2000 : false },
    );

  const createWf = trpc.workflow.create.useMutation({
    onSuccess: () => {
      utils.workflow.list.invalidate();
      setCreateOpen(false);
    },
  });
  const executeWf = trpc.workflow.execute.useMutation({
    onSuccess: (_data, variables) => {
      utils.workflow.get.invalidate({ id: variables.id });
      utils.workflow.executions.invalidate({ workflowId: variables.id });
    },
  });
  const toggleWf = trpc.workflow.update.useMutation({
    onSuccess: () => utils.workflow.list.invalidate(),
  });
  const retryWf = trpc.workflow.retryExecution.useMutation({
    onSuccess: () => utils.workflow.get.invalidate(),
  });
  const cancelWf = trpc.workflow.cancelExecution.useMutation({
    onSuccess: () => utils.workflow.get.invalidate(),
  });

  const [newWf, setNewWf] = useState<{
    name: string;
    description: string;
    trigger: WorkflowTrigger;
    schedule: string;
  }>({ name: "", description: "", trigger: "manual", schedule: "" });

  if (!organizationId || !workspaceId)
    return (
      <div className="py-12 text-center text-slate-500 dark:text-slate-400">
        Select an organization and workspace first
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <GitBranch className="w-6 h-6 text-violet-600" /> Workflow Automation
        </h2>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="w-4 h-4 mr-1" /> Workflow
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New Workflow</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 pt-4">
              <Input
                placeholder="Workflow Name"
                value={newWf.name}
                onChange={(e) =>
                  setNewWf((w) => ({ ...w, name: e.target.value }))
                }
              />
              <Textarea
                placeholder="Description"
                value={newWf.description}
                onChange={(e) =>
                  setNewWf((w) => ({ ...w, description: e.target.value }))
                }
              />
              <Select
                value={newWf.trigger}
                onValueChange={(v) =>
                  setNewWf((w) => ({ ...w, trigger: v as WorkflowTrigger }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manual</SelectItem>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                  <SelectItem value="event">Event</SelectItem>
                  <SelectItem value="threshold">Threshold</SelectItem>
                </SelectContent>
              </Select>
              {newWf.trigger === "scheduled" && (
                <Input
                  placeholder="Cron expression (e.g. 0 9 * * *)"
                  value={newWf.schedule}
                  onChange={(e) =>
                    setNewWf((w) => ({ ...w, schedule: e.target.value }))
                  }
                />
              )}
              <Button
                onClick={() =>
                  createWf.mutate({
                    ...newWf,
                    definition: { nodes: [], edges: [] },
                    organizationId,
                    workspaceId,
                  })
                }
                className="w-full"
                disabled={!newWf.name.trim() || createWf.isPending}
              >
                {createWf.isPending ? "Creating…" : "Create Workflow"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {workflows?.map((wf) => (
          <Card
            key={wf.id}
            className="cursor-pointer hover:shadow-md transition-shadow"
            onClick={() => {
              setSelectedWorkflow(wf);
              setDetailOpen(true);
            }}
          >
            <CardContent className="pt-6">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-violet-50 flex items-center justify-center">
                    <Zap className="w-5 h-5 text-violet-600" />
                  </div>
                  <div>
                    <p className="font-medium">{wf.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {wf.trigger.replace("_", " ")} trigger
                    </p>
                  </div>
                </div>
                <Badge
                  variant={wf.isActive ? "default" : "secondary"}
                  className="text-xs"
                >
                  {wf.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                {wf.description || "No description"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={executeWf.isPending}
                  onClick={(e) => {
                    e.stopPropagation();
                    executeWf.mutate({ id: wf.id, mode: "execute" });
                  }}
                >
                  <Play className="w-3 h-3 mr-1" />{" "}
                  {executeWf.variables?.id === wf.id && executeWf.isPending
                    ? "Queueing…"
                    : "Run"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={executeWf.isPending}
                  onClick={(e) => {
                    e.stopPropagation();
                    executeWf.mutate({ id: wf.id, mode: "simulate" });
                  }}
                >
                  Simulate
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={wf.isActive ? `Deactivate ${wf.name}` : `Activate ${wf.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleWf.mutate({ id: wf.id, isActive: !wf.isActive });
                  }}
                >
                  {wf.isActive ? (
                    <Pause className="w-3 h-3" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      {workflows?.length === 0 && (
        <p className="text-center text-sm text-slate-500 py-8">
          No workflows configured
        </p>
      )}

      {/* Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedWorkflow?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {selectedWorkflow?.description}
            </p>
            <div className="flex gap-2">
              <Badge variant="outline" className="capitalize">
                {selectedWorkflow?.trigger}
              </Badge>
              <Badge
                variant={selectedWorkflow?.isActive ? "default" : "secondary"}
              >
                {selectedWorkflow?.isActive ? "Active" : "Inactive"}
              </Badge>
            </div>
            <div>
              <h4 className="font-medium text-sm">Recent Executions</h4>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Runs are durably queued with retries and persistent steps. Simulation is available separately and performs no actions.
              </p>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Completed</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detailLoading && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-6 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      Loading executions…
                    </TableCell>
                  </TableRow>
                )}
                {!detailLoading && workflowDetail?.executions.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-6 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No executions recorded
                    </TableCell>
                  </TableRow>
                )}
                {workflowDetail?.executions.map((execution) => (
                  <TableRow key={execution.id}>
                    <TableCell>
                      <Badge
                        variant={
                          execution.status === "failed"
                            ? "destructive"
                            : execution.status === "completed"
                              ? "default"
                              : "secondary"
                        }
                        className="text-xs capitalize"
                      >
                        {execution.status === "completed" && (
                          <CheckCircle
                            className="w-3 h-3 mr-1"
                            aria-hidden="true"
                          />
                        )}
                        {execution.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-slate-500 dark:text-slate-400">
                      {formatDate(execution.startedAt)}
                    </TableCell>
                    <TableCell className="text-sm text-slate-500 dark:text-slate-400">
                      {formatDate(execution.completedAt)}
                    </TableCell>
                    <TableCell>
                      {execution.status === "failed" && (
                        <Button size="sm" variant="outline" aria-label={`Retry execution ${execution.id}`} disabled={retryWf.isPending} onClick={() => retryWf.mutate({ executionId: execution.id })}>Retry</Button>
                      )}
                      {["pending", "running"].includes(execution.status) && (
                        <Button size="sm" variant="ghost" aria-label={`Cancel execution ${execution.id}`} disabled={cancelWf.isPending} onClick={() => cancelWf.mutate({ executionId: execution.id })}>Cancel</Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

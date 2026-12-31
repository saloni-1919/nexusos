import { useMemo, useState } from "react";
import { BriefcaseBusiness, CalendarDays, ChevronRight, CirclePlus, FolderKanban, Mail, Plus, Trash2, UserRound, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth";
import { trpc } from "@/providers/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import OrganizationEmail from "@/components/OrganizationEmail";
import { TASK_COLUMNS, type EmployeeStatus, type EmploymentType, type ProjectStatus, type TaskPriority, type TaskStatus } from "@contracts/hr";

const emptyEmployee = { name: "", email: "", jobTitle: "", departmentId: "none", employmentType: "full_time" as EmploymentType, startDate: "" };
const emptyProject = { name: "", description: "", startDate: "", dueDate: "" };
const emptyTask = { title: "", description: "", priority: "medium" as TaskPriority, assigneeId: "none", dueDate: "" };
const priorityStyle: Record<TaskPriority, string> = {
  low: "bg-slate-100 text-slate-600", medium: "bg-blue-50 text-blue-700",
  high: "bg-amber-50 text-amber-700", urgent: "bg-red-50 text-red-700",
};

export default function PeopleProjects() {
  const { organizationId, workspaceId } = useAuth();
  const scope = { organizationId: organizationId ?? "", workspaceId: workspaceId ?? "" };
  const enabled = Boolean(organizationId && workspaceId);
  const utils = trpc.useUtils();
  const { data: employees = [] } = trpc.hr.employees.useQuery(scope, { enabled });
  const { data: departments = [] } = trpc.hr.departments.useQuery(scope, { enabled });
  const { data: projects = [] } = trpc.hr.projects.useQuery(scope, { enabled });
  const [projectId, setProjectId] = useState<string | null>(null);
  const activeProjectId = projectId ?? projects[0]?.id ?? null;
  const { data: tasks = [] } = trpc.hr.tasks.useQuery({ projectId: activeProjectId ?? "" }, { enabled: Boolean(activeProjectId) });
  const activeProject = projects.find((project) => project.id === activeProjectId);

  const [employeeOpen, setEmployeeOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [employeeForm, setEmployeeForm] = useState(emptyEmployee);
  const [departmentForm, setDepartmentForm] = useState({ name: "", description: "" });
  const [projectForm, setProjectForm] = useState(emptyProject);
  const [taskForm, setTaskForm] = useState(emptyTask);
  const [draggedTask, setDraggedTask] = useState<string | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState("");

  const refresh = () => {
    utils.hr.employees.invalidate(); utils.hr.departments.invalidate(); utils.hr.projects.invalidate();
    if (activeProjectId) utils.hr.tasks.invalidate({ projectId: activeProjectId });
  };
  const mutationOptions = (message: string, close?: () => void) => ({
    onSuccess: () => { refresh(); close?.(); toast.success(message); },
    onError: (error: { message: string }) => toast.error(error.message),
  });
  const createEmployee = trpc.hr.createEmployee.useMutation(mutationOptions("Employee added", () => { setEmployeeOpen(false); setEmployeeForm(emptyEmployee); }));
  const createDepartment = trpc.hr.createDepartment.useMutation(mutationOptions("Department created", () => { setDepartmentOpen(false); setDepartmentForm({ name: "", description: "" }); }));
  const createProject = trpc.hr.createProject.useMutation({
    onSuccess: ({ id }) => { refresh(); setProjectId(id); setProjectOpen(false); setProjectForm(emptyProject); toast.success("Project created"); },
    onError: (error) => toast.error(error.message),
  });
  const createTask = trpc.hr.createTask.useMutation(mutationOptions("Task created", () => { setTaskOpen(false); setTaskForm(emptyTask); }));
  const updateEmployee = trpc.hr.updateEmployee.useMutation(mutationOptions("Employee updated"));
  const updateProject = trpc.hr.updateProject.useMutation(mutationOptions("Project updated"));
  const moveTask = trpc.hr.moveTask.useMutation({
    onSuccess: () => { refresh(); toast.success("Task moved"); }, onError: (error) => toast.error(error.message),
  });
  const removeEmployee = trpc.hr.removeEmployee.useMutation(mutationOptions("Employee removed"));
  const removeProject = trpc.hr.removeProject.useMutation({
    onSuccess: () => { setProjectId(null); refresh(); toast.success("Project and its tasks deleted"); }, onError: (error) => toast.error(error.message),
  });
  const removeTask = trpc.hr.removeTask.useMutation(mutationOptions("Task deleted"));

  const filteredEmployees = useMemo(() => {
    const query = employeeSearch.trim().toLowerCase();
    return employees.filter((employee) => !query || [employee.name, employee.email, employee.jobTitle, employee.departmentName]
      .some((value) => value?.toLowerCase().includes(query)));
  }, [employeeSearch, employees]);

  if (!enabled) return <div className="py-16 text-center text-slate-500">Select an organization and workspace to manage people and projects.</div>;

  const move = (taskId: string, status: TaskStatus) => {
    const task = tasks.find((item) => item.id === taskId);
    if (task && task.status !== status) moveTask.mutate({ id: taskId, status });
  };

  return <div className="space-y-5">
    <header className="flex flex-col md:flex-row md:items-end gap-3">
      <div className="flex-1"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">People & delivery</p>
        <h1 className="text-2xl font-bold text-slate-950 mt-1">HR and Project Management</h1>
        <p className="text-sm text-slate-500 mt-1">Keep employee records and project execution in one workspace.</p></div>
      <div className="flex gap-2"><Button variant="outline" onClick={() => setDepartmentOpen(true)}><Plus className="w-4 h-4 mr-2" />Department</Button><Button onClick={() => setEmployeeOpen(true)}><UserRound className="w-4 h-4 mr-2" />Add employee</Button></div>
    </header>

    <Tabs defaultValue="projects">
      <TabsList className="w-full grid grid-cols-3"><TabsTrigger value="projects"><FolderKanban className="w-4 h-4 mr-2" />Projects</TabsTrigger><TabsTrigger value="employees"><UsersRound className="w-4 h-4 mr-2" />Employees <Badge variant="secondary" className="ml-2">{employees.length}</Badge></TabsTrigger><TabsTrigger value="invitations"><Mail className="w-4 h-4 mr-2" />Invitations</TabsTrigger></TabsList>
      <TabsContent value="employees" className="space-y-4 mt-4">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center"><Input className="max-w-sm" placeholder="Search name, role, email or department" aria-label="Search employees" value={employeeSearch} onChange={(event) => setEmployeeSearch(event.target.value)} /><span className="text-xs text-slate-500">{departments.length} departments · {employees.filter((employee) => employee.status === "active").length} active employees</span></div>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Role</TableHead><TableHead>Department</TableHead><TableHead>Employment</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>{filteredEmployees.map((employee) => <TableRow key={employee.id}>
            <TableCell><div className="flex items-center gap-3"><div className="w-9 h-9 rounded-full bg-blue-50 text-blue-700 grid place-items-center font-semibold text-xs">{employee.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</div><div><p className="font-medium text-slate-900">{employee.name}</p><p className="text-xs text-slate-500 flex items-center gap-1"><Mail className="w-3 h-3" />{employee.email}</p></div></div></TableCell>
            <TableCell>{employee.jobTitle}<span className="block text-xs text-slate-500">{employee.startDate ? `Started ${employee.startDate}` : "Start date not set"}</span></TableCell>
            <TableCell>{employee.departmentName ?? "Unassigned"}</TableCell><TableCell className="capitalize">{employee.employmentType.replace("_", " ")}</TableCell>
            <TableCell><Select value={employee.status} onValueChange={(status) => updateEmployee.mutate({ id: employee.id, status: status as EmployeeStatus })}><SelectTrigger className="w-32" aria-label={`Status for ${employee.name}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="on_leave">On leave</SelectItem><SelectItem value="terminated">Terminated</SelectItem></SelectContent></Select></TableCell>
            <TableCell className="text-right"><Button variant="ghost" size="icon" aria-label={`Remove ${employee.name}`} onClick={() => { if (window.confirm(`Remove ${employee.name}? Their task assignments will be cleared.`)) removeEmployee.mutate({ id: employee.id }); }}><Trash2 className="w-4 h-4 text-red-600" /></Button></TableCell>
          </TableRow>)}</TableBody>
        </Table>{filteredEmployees.length === 0 && <p className="p-10 text-center text-sm text-slate-500">No employees match this view.</p>}</div>
      </TabsContent>

      <TabsContent value="projects" className="space-y-4 mt-4">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {projects.map((project) => <button key={project.id} onClick={() => setProjectId(project.id)} className={`shrink-0 min-h-11 px-4 rounded-lg border text-left ${activeProjectId === project.id ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}><span className="block text-sm font-medium">{project.name}</span><span className={`text-[11px] capitalize ${activeProjectId === project.id ? "text-white" : "text-slate-500"}`}>{project.status.replace("_", " ")}</span></button>)}
          <Button variant="outline" className="shrink-0" onClick={() => setProjectOpen(true)}><Plus className="w-4 h-4 mr-2" />New project</Button>
        </div>

        {activeProject ? <>
          <div className="flex flex-col lg:flex-row lg:items-center gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex-1"><h2 className="font-semibold text-lg">{activeProject.name}</h2><p className="text-sm text-slate-500">{activeProject.description || "No project description."}</p><div className="flex gap-4 text-xs text-slate-500 mt-2">{activeProject.dueDate && <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" />Due {activeProject.dueDate}</span>}<span>{tasks.length} tasks · {tasks.filter((task) => task.status === "done").length} completed</span></div></div>
            <Select value={activeProject.status} onValueChange={(status) => updateProject.mutate({ id: activeProject.id, status: status as ProjectStatus })}><SelectTrigger className="w-36" aria-label="Project status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="planning">Planning</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="on_hold">On hold</SelectItem><SelectItem value="completed">Completed</SelectItem></SelectContent></Select>
            <Button onClick={() => setTaskOpen(true)}><CirclePlus className="w-4 h-4 mr-2" />Add task</Button>
            <Button variant="ghost" size="icon" aria-label={`Delete ${activeProject.name}`} onClick={() => { if (window.confirm(`Delete “${activeProject.name}” and all of its tasks?`)) removeProject.mutate({ id: activeProject.id }); }}><Trash2 className="w-4 h-4 text-red-600" /></Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-start">
            {TASK_COLUMNS.map((column) => {
              const columnTasks = tasks.filter((task) => task.status === column.id);
              return <section key={column.id} aria-label={`${column.label} tasks`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggedTask) move(draggedTask, column.id); setDraggedTask(null); }} className={`min-h-56 rounded-xl border p-2.5 transition-colors ${draggedTask ? "border-blue-300 bg-blue-50/40" : "border-slate-200 bg-slate-100/70"}`}>
                <header className="flex items-center px-1 py-1.5 mb-2"><h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">{column.label}</h3><Badge variant="secondary" className="ml-auto">{columnTasks.length}</Badge></header>
                <div className="space-y-2.5">{columnTasks.map((task) => <article key={task.id} draggable onDragStart={(event) => { setDraggedTask(task.id); event.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDraggedTask(null)} className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm cursor-grab active:cursor-grabbing focus-within:border-blue-400">
                  <div className="flex items-start gap-2"><Badge className={priorityStyle[task.priority]}>{task.priority}</Badge><Button variant="ghost" size="icon" className="ml-auto w-11 h-11 sm:w-8 sm:h-8 -m-2 sm:-m-1" aria-label={`Delete ${task.title}`} onClick={() => { if (window.confirm(`Delete “${task.title}”?`)) removeTask.mutate({ id: task.id }); }}><Trash2 className="w-3.5 h-3.5 text-slate-400" /></Button></div>
                  <h4 className="font-medium text-sm text-slate-900 mt-2">{task.title}</h4>{task.description && <p className="text-xs text-slate-500 mt-1 line-clamp-3">{task.description}</p>}
                  <div className="flex items-center gap-2 mt-3 text-[11px] text-slate-500"><span className="truncate">{task.assigneeName ?? "Unassigned"}</span>{task.dueDate && <span className="ml-auto whitespace-nowrap">{task.dueDate}</span>}</div>
                  <label className="sr-only" htmlFor={`status-${task.id}`}>Move {task.title}</label><select id={`status-${task.id}`} value={task.status} onChange={(event) => move(task.id, event.target.value as TaskStatus)} className="mt-3 w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-600">{TASK_COLUMNS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select>
                </article>)}</div>
                {columnTasks.length === 0 && <p className="text-center text-xs text-slate-600 py-8">Drop a task here</p>}
              </section>;
            })}
          </div>
        </> : <div className="min-h-96 grid place-items-center rounded-xl border border-dashed border-slate-300 bg-white text-center"><div><BriefcaseBusiness className="w-12 h-12 text-slate-300 mx-auto mb-3" /><h2 className="font-semibold">Create your first project</h2><p className="text-sm text-slate-500 mt-1 mb-4">Organize work into an accessible, drag-and-drop Kanban board.</p><Button onClick={() => setProjectOpen(true)}>New project<ChevronRight className="w-4 h-4 ml-1" /></Button></div></div>}
      </TabsContent>
      <TabsContent value="invitations"><OrganizationEmail organizationId={organizationId!} /></TabsContent>
    </Tabs>

    <Dialog open={employeeOpen} onOpenChange={setEmployeeOpen}><DialogContent><DialogHeader><DialogTitle>Add employee</DialogTitle></DialogHeader><div className="grid gap-3 pt-2">
      <label className="text-sm font-medium">Full name<Input required className="mt-1.5" value={employeeForm.name} onChange={(event) => setEmployeeForm({ ...employeeForm, name: event.target.value })} /></label>
      <label className="text-sm font-medium">Work email<Input required type="email" className="mt-1.5" value={employeeForm.email} onChange={(event) => setEmployeeForm({ ...employeeForm, email: event.target.value })} /></label>
      <label className="text-sm font-medium">Job title<Input required className="mt-1.5" value={employeeForm.jobTitle} onChange={(event) => setEmployeeForm({ ...employeeForm, jobTitle: event.target.value })} /></label>
      <div className="grid sm:grid-cols-2 gap-3"><label className="text-sm font-medium">Department<Select value={employeeForm.departmentId} onValueChange={(departmentId) => setEmployeeForm({ ...employeeForm, departmentId })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{departments.map((department) => <SelectItem key={department.id} value={department.id}>{department.name}</SelectItem>)}</SelectContent></Select></label><label className="text-sm font-medium">Employment type<Select value={employeeForm.employmentType} onValueChange={(employmentType) => setEmployeeForm({ ...employeeForm, employmentType: employmentType as EmploymentType })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="full_time">Full time</SelectItem><SelectItem value="part_time">Part time</SelectItem><SelectItem value="contractor">Contractor</SelectItem><SelectItem value="intern">Intern</SelectItem></SelectContent></Select></label></div>
      <label className="text-sm font-medium">Start date<Input type="date" className="mt-1.5" value={employeeForm.startDate} onChange={(event) => setEmployeeForm({ ...employeeForm, startDate: event.target.value })} /></label>
      <Button disabled={!employeeForm.name.trim() || !employeeForm.email.trim() || !employeeForm.jobTitle.trim() || createEmployee.isPending} onClick={() => createEmployee.mutate({ ...scope, ...employeeForm, departmentId: employeeForm.departmentId === "none" ? undefined : employeeForm.departmentId, startDate: employeeForm.startDate || undefined })}>Add employee</Button>
    </div></DialogContent></Dialog>

    <Dialog open={departmentOpen} onOpenChange={setDepartmentOpen}><DialogContent><DialogHeader><DialogTitle>Create department</DialogTitle></DialogHeader><div className="space-y-3 pt-2"><Input placeholder="Department name" aria-label="Department name" value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} /><Textarea placeholder="Purpose or responsibilities" aria-label="Department description" value={departmentForm.description} onChange={(event) => setDepartmentForm({ ...departmentForm, description: event.target.value })} /><Button className="w-full" disabled={!departmentForm.name.trim() || createDepartment.isPending} onClick={() => createDepartment.mutate({ ...scope, ...departmentForm })}>Create department</Button></div></DialogContent></Dialog>

    <Dialog open={projectOpen} onOpenChange={setProjectOpen}><DialogContent><DialogHeader><DialogTitle>Create project</DialogTitle></DialogHeader><div className="space-y-3 pt-2"><Input placeholder="Project name" aria-label="Project name" value={projectForm.name} onChange={(event) => setProjectForm({ ...projectForm, name: event.target.value })} /><Textarea placeholder="Project outcome and scope" aria-label="Project description" value={projectForm.description} onChange={(event) => setProjectForm({ ...projectForm, description: event.target.value })} /><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Start date<Input type="date" className="mt-1.5" value={projectForm.startDate} onChange={(event) => setProjectForm({ ...projectForm, startDate: event.target.value })} /></label><label className="text-sm font-medium">Due date<Input type="date" className="mt-1.5" value={projectForm.dueDate} onChange={(event) => setProjectForm({ ...projectForm, dueDate: event.target.value })} /></label></div><Button className="w-full" disabled={!projectForm.name.trim() || createProject.isPending} onClick={() => createProject.mutate({ ...scope, ...projectForm, startDate: projectForm.startDate || undefined, dueDate: projectForm.dueDate || undefined })}>Create project</Button></div></DialogContent></Dialog>

    <Dialog open={taskOpen} onOpenChange={setTaskOpen}><DialogContent><DialogHeader><DialogTitle>Add task to {activeProject?.name}</DialogTitle></DialogHeader><div className="space-y-3 pt-2"><Input placeholder="Task title" aria-label="Task title" value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} /><Textarea placeholder="Acceptance criteria or task details" aria-label="Task description" value={taskForm.description} onChange={(event) => setTaskForm({ ...taskForm, description: event.target.value })} /><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Priority<Select value={taskForm.priority} onValueChange={(priority) => setTaskForm({ ...taskForm, priority: priority as TaskPriority })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="low">Low</SelectItem><SelectItem value="medium">Medium</SelectItem><SelectItem value="high">High</SelectItem><SelectItem value="urgent">Urgent</SelectItem></SelectContent></Select></label><label className="text-sm font-medium">Due date<Input type="date" className="mt-1.5" value={taskForm.dueDate} onChange={(event) => setTaskForm({ ...taskForm, dueDate: event.target.value })} /></label></div><label className="text-sm font-medium">Assignee<Select value={taskForm.assigneeId} onValueChange={(assigneeId) => setTaskForm({ ...taskForm, assigneeId })}><SelectTrigger className="mt-1.5 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{employees.filter((employee) => employee.status === "active").map((employee) => <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>)}</SelectContent></Select></label><Button className="w-full" disabled={!taskForm.title.trim() || createTask.isPending} onClick={() => { if (activeProjectId) createTask.mutate({ projectId: activeProjectId, ...taskForm, assigneeId: taskForm.assigneeId === "none" ? undefined : taskForm.assigneeId, dueDate: taskForm.dueDate || undefined }); }}>Create task</Button></div></DialogContent></Dialog>
  </div>;
}

import { useState } from "react";
import { Activity, Database, FileText, Mail, RefreshCw, Server } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const uptime = (seconds: number) => `${Math.floor(seconds / 86400)}d ${Math.floor(seconds / 3600) % 24}h ${Math.floor(seconds / 60) % 60}m`;

export default function SystemMonitor() {
  const [level, setLevel] = useState<"all" | "debug" | "info" | "warn" | "error">("all");
  const [search, setSearch] = useState("");
  const metrics = trpc.admin.systemMetrics.useQuery(undefined, { refetchInterval: 10000 });
  const logs = trpc.admin.runtimeLogs.useQuery({ level, search: search || undefined, limit: 100 }, { refetchInterval: 15000 });
  const data = metrics.data;
  return <div className="space-y-5">
    <section className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <div className="bg-white border rounded-xl p-4"><Server className="w-5 h-5 text-blue-600 mb-3" /><p className="text-xs text-slate-500">Process uptime</p><p className="text-xl font-semibold mt-1">{data ? uptime(data.process.uptimeSeconds) : "—"}</p><p className="text-xs text-slate-500 mt-1">{data?.process.nodeVersion} · {data?.process.platform}</p></div>
      <div className="bg-white border rounded-xl p-4"><Activity className="w-5 h-5 text-violet-600 mb-3" /><p className="text-xs text-slate-500">Heap used / allocated</p><p className="text-xl font-semibold mt-1">{data ? `${data.process.heapUsedMb} / ${data.process.heapTotalMb} MB` : "—"}</p><p className="text-xs text-slate-500 mt-1">RSS {data?.process.rssMb ?? "—"} MB · External {data?.process.externalMb ?? "—"} MB</p></div>
      <div className="bg-white border rounded-xl p-4"><Database className={`w-5 h-5 mb-3 ${data?.database.connected ? "text-emerald-600" : "text-red-600"}`} /><p className="text-xs text-slate-500">Database check</p><div className="flex items-center gap-2 mt-1"><p className="text-xl font-semibold">{data ? data.database.connected ? "Connected" : "Unavailable" : "Checking"}</p>{data && <Badge variant={data.database.connected ? "default" : "destructive"}>{data.database.latencyMs} ms</Badge>}</div>{data?.database.error && <p className="text-xs text-red-600 mt-1 break-words">{data.database.error}</p>}</div>
      <div className="bg-white border rounded-xl p-4"><Mail className="w-5 h-5 text-amber-600 mb-3" /><p className="text-xs text-slate-500">SendGrid</p><p className="text-xl font-semibold mt-1">{data ? data.email.configured ? "Configured" : "Not configured" : "—"}</p><p className="text-xs text-slate-500 mt-1">Credentials remain server-side</p></div>
    </section>
    <div className="flex items-center"><p className="text-xs text-slate-500">Metrics refresh every 10 seconds{data && ` · Last checked ${new Date(data.checkedAt).toLocaleTimeString()}`}</p><Button variant="ghost" size="sm" className="ml-auto" onClick={() => { metrics.refetch(); logs.refetch(); }}><RefreshCw className="w-4 h-4 mr-1" />Refresh</Button></div>

    <section className="bg-[#1E1E24] text-[#E0E0E0] rounded-xl overflow-hidden border border-[#4A4A5A]">
      <header className="p-4 border-b border-[#4A4A5A] flex flex-col lg:flex-row gap-3 lg:items-center"><div className="flex-1"><h2 className="font-semibold flex items-center gap-2"><FileText className="w-4 h-4 text-[#00AAFF]" />Runtime log viewer</h2><p className="text-xs text-[#9A9AAB] mt-1">Bounded to the latest 512 KB · credentials and sensitive fields are scrubbed · refreshes every 15 seconds</p></div><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter message or request ID" aria-label="Filter runtime logs" className="bg-[#2A2A33] border-[#4A4A5A] text-white lg:max-w-xs" /><Select value={level} onValueChange={(value) => setLevel(value as typeof level)}><SelectTrigger aria-label="Runtime log level" className="bg-[#2A2A33] border-[#4A4A5A] text-white lg:w-32"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All levels</SelectItem><SelectItem value="debug">Debug</SelectItem><SelectItem value="info">Info</SelectItem><SelectItem value="warn">Warn</SelectItem><SelectItem value="error">Error</SelectItem></SelectContent></Select></header>
      <div className="max-h-[540px] overflow-auto font-mono text-xs" tabIndex={0} role="region" aria-label="Runtime log entries">{logs.data?.items.length ? logs.data.items.map((entry, index) => <article key={`${entry.ts}-${entry.requestId}-${index}`} className="grid lg:grid-cols-[170px_70px_90px_minmax(0,1fr)] gap-2 px-4 py-3 border-b border-[#2A2A33] last:border-0"><time className="text-[#9A9AAB]">{entry.ts ? new Date(entry.ts).toLocaleString() : "—"}</time><Badge variant={entry.level === "error" ? "destructive" : "secondary"} className="w-fit h-5 uppercase">{entry.level}</Badge><span className="text-[#00AAFF]">{entry.source}</span><div className="min-w-0"><p className="whitespace-pre-wrap break-words">{entry.msg}</p>{entry.requestId && <p className="text-[#9A9AAB] mt-1">request: {entry.requestId}</p>}{entry.stack && <details className="mt-1"><summary className="cursor-pointer text-[#9A9AAB]">Stack trace</summary><pre className="whitespace-pre-wrap break-words text-red-300 mt-2">{entry.stack}</pre></details>}</div></article>) : <p className="p-10 text-center text-[#9A9AAB]">{logs.data?.fileAvailable === false ? "No runtime log file is available in this environment." : "No log entries match this filter."}</p>}</div>
    </section>
  </div>;
}

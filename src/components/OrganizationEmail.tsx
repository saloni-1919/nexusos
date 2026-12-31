import { useState } from "react";
import { Copy, MailCheck, Send, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const inviteRoles = [
  { id: "role-admin", label: "Organization Administrator" }, { id: "role-finance", label: "Finance Manager" },
  { id: "role-ops", label: "Operations Manager" }, { id: "role-procurement", label: "Procurement Manager" },
  { id: "role-sales", label: "Sales Manager" }, { id: "role-analyst", label: "Data Analyst" },
  { id: "role-engineer", label: "Data Engineer" }, { id: "role-employee", label: "Employee" },
  { id: "role-viewer", label: "Viewer" }, { id: "role-auditor", label: "Auditor" },
];
const deliveryLabel = { sent: "Accepted by SendGrid", not_configured: "Not configured", failed: "Delivery failed", queued: "Queued" };

export default function OrganizationEmail({ organizationId }: { organizationId: string }) {
  const utils = trpc.useUtils();
  const { data: config } = trpc.email.config.useQuery();
  const { data: invitations = [] } = trpc.email.invitations.useQuery({ organizationId });
  const { data: deliveries = [] } = trpc.email.deliveries.useQuery({ organizationId });
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("role-employee");
  const [alertOpen, setAlertOpen] = useState(false);
  const [alert, setAlert] = useState({ recipient: "", title: "", body: "" });
  const refresh = () => { utils.email.invitations.invalidate({ organizationId }); utils.email.deliveries.invalidate({ organizationId }); };
  const report = (status: "sent" | "not_configured" | "failed", error?: string) => {
    if (status === "sent") toast.success("SendGrid accepted the message");
    else if (status === "not_configured") toast.warning("Email is not configured; use the invitation link instead");
    else toast.error(error || "Email delivery failed");
  };
  const invite = trpc.email.createInvitation.useMutation({
    onSuccess: async (result) => {
      refresh(); setEmail(""); report(result.deliveryStatus, result.deliveryError);
      await navigator.clipboard?.writeText(result.inviteUrl); toast("Invitation link copied", { description: result.inviteUrl });
    },
    onError: (error) => toast.error(error.message),
  });
  const sendAlert = trpc.email.sendAlert.useMutation({
    onSuccess: (result) => { refresh(); setAlertOpen(false); setAlert({ recipient: "", title: "", body: "" }); report(result.deliveryStatus, result.deliveryError); },
    onError: (error) => toast.error(error.message),
  });
  const test = trpc.email.sendTest.useMutation({ onSuccess: (result) => { refresh(); report(result.status, result.error); }, onError: (error) => toast.error(error.message) });

  return <div className="space-y-5 mt-4">
    <section className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex flex-col md:flex-row md:items-center gap-3"><div className="flex-1"><h2 className="font-semibold flex items-center gap-2"><Settings2 className="w-4 h-4 text-blue-600" />Email delivery</h2><p className="text-xs text-slate-500 mt-1">Invitations and alerts use SendGrid. Delivery is verified separately from invitation creation.</p></div><Badge variant={config?.configured ? "default" : "secondary"}>{config?.configured ? "SendGrid configured" : "SendGrid not configured"}</Badge><Button variant="outline" size="sm" disabled={!config?.configured || test.isPending} onClick={() => test.mutate({ organizationId })}><MailCheck className="w-4 h-4 mr-2" />Send test to me</Button></div>
    </section>

    <section className="grid lg:grid-cols-[1fr_1.4fr] gap-4 items-start">
      <div className="bg-white border border-slate-200 rounded-xl p-4"><h2 className="font-semibold">Invite a member</h2><p className="text-xs text-slate-500 mt-1 mb-4">Owner and super-administrator roles cannot be granted by invitation.</p><div className="space-y-3">
        <label className="block text-sm font-medium">Email address<Input type="email" className="mt-1.5" placeholder="teammate@company.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="block text-sm font-medium">Organization role<Select value={roleId} onValueChange={setRoleId}><SelectTrigger className="w-full mt-1.5"><SelectValue /></SelectTrigger><SelectContent>{inviteRoles.map((role) => <SelectItem key={role.id} value={role.id}>{role.label}</SelectItem>)}</SelectContent></Select></label>
        <Button className="w-full" disabled={!email.trim() || invite.isPending} onClick={() => invite.mutate({ organizationId, email, roleId, origin: window.location.origin })}><Send className="w-4 h-4 mr-2" />Create invitation</Button>
        <Button variant="outline" className="w-full" onClick={() => setAlertOpen(true)}>Send an alert to a member</Button>
      </div></div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden"><h2 className="font-semibold p-4 border-b">Invitations</h2><div className="max-h-80 overflow-auto">{invitations.length ? invitations.map((invitation) => <div key={invitation.id} className="px-4 py-3 border-b last:border-0 flex items-center gap-3"><div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{invitation.email}</p><p className="text-xs text-slate-500">{inviteRoles.find((role) => role.id === invitation.roleId)?.label ?? invitation.roleId} · Expires {new Date(invitation.expiresAt).toLocaleDateString()}</p></div><Badge variant={invitation.acceptedAt ? "default" : invitation.expiresAt < new Date() ? "secondary" : "outline"}>{invitation.acceptedAt ? "Accepted" : invitation.expiresAt < new Date() ? "Expired" : "Pending"}</Badge></div>) : <p className="p-8 text-center text-sm text-slate-500">No invitations created yet.</p>}</div></div>
    </section>

    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden"><div className="p-4 border-b"><h2 className="font-semibold">Delivery log</h2><p className="text-xs text-slate-500 mt-1">Message content and SendGrid credentials are never written to this log.</p></div><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="text-left p-3">Recipient</th><th className="text-left p-3">Subject</th><th className="text-left p-3">Type</th><th className="text-left p-3">Status</th><th className="text-left p-3">Created</th></tr></thead><tbody>{deliveries.map((delivery) => <tr key={delivery.id} className="border-t"><td className="p-3">{delivery.recipient}</td><td className="p-3 max-w-64 truncate" title={delivery.subject}>{delivery.subject}</td><td className="p-3 capitalize">{delivery.category}</td><td className="p-3"><Badge variant={delivery.status === "sent" ? "default" : delivery.status === "failed" ? "destructive" : "secondary"}>{deliveryLabel[delivery.status]}</Badge>{delivery.error && <span className="block text-red-600 mt-1 max-w-64 truncate" title={delivery.error}>{delivery.error}</span>}</td><td className="p-3 text-slate-500">{new Date(delivery.createdAt).toLocaleString()}</td></tr>)}</tbody></table>{deliveries.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No delivery attempts yet.</p>}</div></section>

    <Dialog open={alertOpen} onOpenChange={setAlertOpen}><DialogContent><DialogHeader><DialogTitle>Send an organization alert</DialogTitle></DialogHeader><div className="space-y-3 pt-2"><label className="block text-sm font-medium">Member email<Input type="email" className="mt-1.5" value={alert.recipient} onChange={(event) => setAlert({ ...alert, recipient: event.target.value })} /></label><label className="block text-sm font-medium">Subject<Input className="mt-1.5" value={alert.title} onChange={(event) => setAlert({ ...alert, title: event.target.value })} /></label><label className="block text-sm font-medium">Message<Textarea className="mt-1.5" value={alert.body} onChange={(event) => setAlert({ ...alert, body: event.target.value })} /></label><Button className="w-full" disabled={!alert.recipient || !alert.title.trim() || !alert.body.trim() || sendAlert.isPending} onClick={() => sendAlert.mutate({ organizationId, ...alert })}><Copy className="w-4 h-4 mr-2" />Send alert</Button></div></DialogContent></Dialog>
  </div>;
}

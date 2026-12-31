import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, BookOpen, CheckCircle } from "lucide-react";

type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";

const ACCOUNT_COLORS: Record<string, string> = {
  asset: "bg-blue-50 text-blue-700 border-blue-200",
  liability: "bg-rose-50 text-rose-700 border-rose-200",
  equity: "bg-violet-50 text-violet-700 border-violet-200",
  revenue: "bg-emerald-50 text-emerald-700 border-emerald-200",
  expense: "bg-amber-50 text-amber-700 border-amber-200",
};

export default function Finance() {
  const { organizationId } = useAuth();
  const [activeTab, setActiveTab] = useState("coa");
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [jeOpen, setJeOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const utils = trpc.useUtils();
  const { data: accounts } = trpc.finance.chartOfAccounts.useQuery(
    { organizationId: organizationId || "" },
    { enabled: !!organizationId }
  );
  const { data: journalEntries } = trpc.finance.journalEntries.useQuery(
    { organizationId: organizationId || "", period },
    { enabled: !!organizationId }
  );
  const { data: trialBalance } = trpc.finance.trialBalance.useQuery(
    { organizationId: organizationId || "", period },
    { enabled: !!organizationId && activeTab === "trial" }
  );
  const { data: pnl } = trpc.finance.profitAndLoss.useQuery(
    { organizationId: organizationId || "", fromPeriod: period, toPeriod: period },
    { enabled: !!organizationId && activeTab === "pnl" }
  );
  const { data: balanceSheet } = trpc.finance.balanceSheet.useQuery(
    { organizationId: organizationId || "", asOfPeriod: period },
    { enabled: !!organizationId && activeTab === "balance" }
  );

  const createAccount = trpc.finance.createAccount.useMutation({ onSuccess: () => { utils.finance.chartOfAccounts.invalidate(); setAccountOpen(false); } });
  const createJE = trpc.finance.createJournalEntry.useMutation({ onSuccess: () => { utils.finance.journalEntries.invalidate(); setJeOpen(false); } });

  const [newAccount, setNewAccount] = useState<{ code: string; name: string; type: AccountType; subType: string }>({ code: "", name: "", type: "asset", subType: "" });
  const [newJE, setNewJE] = useState({ entryNumber: "", date: new Date().toISOString().slice(0, 10), description: "", period, lines: [{ accountId: "", debit: 0, credit: 0, description: "" }] });

  if (!organizationId) return <div className="py-12 text-center text-slate-500 dark:text-slate-400">Select an organization first</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold flex items-center gap-2"><BookOpen className="w-6 h-6 text-emerald-600" /> Finance & Accounting</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Input type="month" aria-label="Finance reporting period" value={period} onChange={e => setPeriod(e.target.value)} className="w-40" />
          <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Plus className="w-4 h-4 mr-1" /> Account</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New Account</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <Input placeholder="Account Code" value={newAccount.code} onChange={e => setNewAccount(a => ({ ...a, code: e.target.value }))} />
                <Input placeholder="Account Name" value={newAccount.name} onChange={e => setNewAccount(a => ({ ...a, name: e.target.value }))} />
                <Select value={newAccount.type} onValueChange={v => setNewAccount(a => ({ ...a, type: v as AccountType }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="asset">Asset</SelectItem>
                    <SelectItem value="liability">Liability</SelectItem>
                    <SelectItem value="equity">Equity</SelectItem>
                    <SelectItem value="revenue">Revenue</SelectItem>
                    <SelectItem value="expense">Expense</SelectItem>
                  </SelectContent>
                </Select>
                <Button onClick={() => createAccount.mutate({ ...newAccount, organizationId })} className="w-full">Create Account</Button>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={jeOpen} onOpenChange={setJeOpen}>
            <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" /> Journal Entry</Button></DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader><DialogTitle>New Journal Entry</DialogTitle></DialogHeader>
              <div className="space-y-3 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <Input placeholder="Entry Number" value={newJE.entryNumber} onChange={e => setNewJE(j => ({ ...j, entryNumber: e.target.value }))} />
                  <Input type="date" value={newJE.date} onChange={e => setNewJE(j => ({ ...j, date: e.target.value }))} />
                </div>
                <Input placeholder="Description" value={newJE.description} onChange={e => setNewJE(j => ({ ...j, description: e.target.value }))} />
                {newJE.lines.map((line, i) => (
                  <div key={i} className="flex gap-2 items-end">
                    <Select value={line.accountId} onValueChange={v => { const lines = [...newJE.lines]; lines[i].accountId = v; setNewJE(j => ({ ...j, lines })); }}>
                      <SelectTrigger className="flex-1"><SelectValue placeholder="Account" /></SelectTrigger>
                      <SelectContent>{accounts?.map(a => <SelectItem key={a.id} value={a.id}>{a.code} — {a.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="number" placeholder="Debit" className="w-24" value={line.debit} onChange={e => { const lines = [...newJE.lines]; lines[i].debit = parseFloat(e.target.value) || 0; setNewJE(j => ({ ...j, lines })); }} />
                    <Input type="number" placeholder="Credit" className="w-24" value={line.credit} onChange={e => { const lines = [...newJE.lines]; lines[i].credit = parseFloat(e.target.value) || 0; setNewJE(j => ({ ...j, lines })); }} />
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => setNewJE(j => ({ ...j, lines: [...j.lines, { accountId: "", debit: 0, credit: 0, description: "" }] }))}>
                  <Plus className="w-3 h-3 mr-1" /> Add Line
                </Button>
                <div className="flex justify-between text-sm font-medium">
                  <span>Total Debit: ${newJE.lines.reduce((s, l) => s + l.debit, 0).toFixed(2)}</span>
                  <span>Total Credit: ${newJE.lines.reduce((s, l) => s + l.credit, 0).toFixed(2)}</span>
                </div>
                <Button onClick={() => createJE.mutate({ ...newJE, period, organizationId })} className="w-full" disabled={Math.abs(newJE.lines.reduce((s, l) => s + l.debit, 0) - newJE.lines.reduce((s, l) => s + l.credit, 0)) > 0.001}>
                  Create Journal Entry
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="coa">Chart of Accounts</TabsTrigger>
          <TabsTrigger value="journal">Journal Entries</TabsTrigger>
          <TabsTrigger value="trial">Trial Balance</TabsTrigger>
          <TabsTrigger value="pnl">P&L</TabsTrigger>
          <TabsTrigger value="balance">Balance Sheet</TabsTrigger>
        </TabsList>

        <TabsContent value="coa">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {accounts?.map(a => (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono text-xs">{a.code}</TableCell>
                      <TableCell className="font-medium">{a.name}</TableCell>
                      <TableCell><Badge variant="outline" className={`capitalize text-xs ${ACCOUNT_COLORS[a.type] || ""}`}>{a.type}</Badge></TableCell>
                      <TableCell><Badge variant={a.isActive ? "default" : "secondary"} className="text-xs">{a.isActive ? "Active" : "Inactive"}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {accounts?.length === 0 && <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">No accounts found</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="journal">
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Entry #</TableHead><TableHead>Date</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead>Status</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {journalEntries?.map(je => (
                    <TableRow key={je.id}>
                      <TableCell className="font-mono text-xs">{je.entryNumber}</TableCell>
                      <TableCell className="text-sm">{new Date(je.date).toLocaleDateString()}</TableCell>
                      <TableCell>{je.description || "—"}</TableCell>
                      <TableCell className="text-right">${je.totalDebit}</TableCell>
                      <TableCell className="text-right">${je.totalCredit}</TableCell>
                      <TableCell>{je.isPosted ? <Badge className="text-xs"><CheckCircle className="w-3 h-3 mr-1" /> Posted</Badge> : <Badge variant="outline" className="text-xs">Draft</Badge>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {journalEntries?.length === 0 && <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">No journal entries</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="trial">
          <Card>
            <CardHeader><CardTitle className="text-base">Trial Balance — {period}</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Account</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead className="text-right">Balance</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {trialBalance?.accounts.map((a) => (
                    <TableRow key={a.account.id}>
                      <TableCell>{a.account.code} — {a.account.name}</TableCell>
                      <TableCell className="text-right">${a.debit.toFixed(2)}</TableCell>
                      <TableCell className="text-right">${a.credit.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-medium">${a.balance.toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex justify-between mt-4 pt-4 border-t font-bold">
                <span>Totals</span>
                <span className="text-right">${trialBalance?.totalDebit.toFixed(2)}</span>
                <span className="text-right">${trialBalance?.totalCredit.toFixed(2)}</span>
                <span />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pnl">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-slate-500 dark:text-slate-400">Revenue</p>
                <p className="text-2xl font-bold text-emerald-600">${pnl?.revenue.toFixed(2) || "0.00"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-slate-500 dark:text-slate-400">Expenses</p>
                <p className="text-2xl font-bold text-rose-600">${pnl?.expenses.toFixed(2) || "0.00"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-slate-500 dark:text-slate-400">Net Income</p>
                <p className="text-2xl font-bold text-blue-600">${pnl?.netIncome.toFixed(2) || "0.00"}</p>
              </CardContent>
            </Card>
          </div>
          <Card className="mt-4">
            <CardHeader><CardTitle className="text-base">Profit & Loss Detail</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Account</TableHead><TableHead className="text-right">Amount</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {pnl?.details.map((d) => (
                    <TableRow key={d.account.id}>
                      <TableCell>{d.account.code} — {d.account.name}</TableCell>
                      <TableCell className="text-right font-medium">${d.amount.toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="balance">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-slate-500 dark:text-slate-400">Total Assets</p>
                <p className="text-2xl font-bold text-blue-600">${balanceSheet?.assets.toFixed(2) || "0.00"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-slate-500 dark:text-slate-400">Total Liabilities</p>
                <p className="text-2xl font-bold text-rose-600">${balanceSheet?.liabilities.toFixed(2) || "0.00"}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm text-slate-500 dark:text-slate-400">Total Equity</p>
                <p className="text-2xl font-bold text-violet-600">${balanceSheet?.equity.toFixed(2) || "0.00"}</p>
              </CardContent>
            </Card>
          </div>
          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="text-base">Balance Sheet Detail</CardTitle>
              <CardDescription>{balanceSheet?.balanced ? "✅ Balanced" : "❌ Not Balanced"}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Account</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Amount</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {balanceSheet?.details.map((d) => (
                    <TableRow key={d.account.id}>
                      <TableCell>{d.account.code} — {d.account.name}</TableCell>
                      <TableCell><Badge variant="outline" className="capitalize text-xs">{d.account.type}</Badge></TableCell>
                      <TableCell className="text-right font-medium">${d.amount.toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

import { useState, useRef, useEffect } from "react";
import { trpc, type RouterOutputs } from "@/providers/trpc";

type AnalysisType = "full" | "summary" | "entities" | "sentiment" | "actions";
type AnalysisResponse = RouterOutputs["ai"]["analyze"];
type SqlResponse = RouterOutputs["ai"]["nlToSql"];

const ANALYSIS_TYPES: AnalysisType[] = ["full", "summary", "entities", "sentiment", "actions"];
import { useAuth } from "@/providers/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Brain, MessageSquare, Database, Send, Plus, Loader2, Sparkles } from "lucide-react";

export default function AIAnalyst() {
  const { organizationId } = useAuth();
  const [activeTab, setActiveTab] = useState("chat");
  const [chatInput, setChatInput] = useState("");
  const [selectedConv, setSelectedConv] = useState<string | null>(null);
  const [nlQuestion, setNlQuestion] = useState("");
  const [nlResult, setNlResult] = useState<SqlResponse | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const utils = trpc.useUtils();
  const { data: conversations } = trpc.ai.conversations.useQuery(undefined, { enabled: !!organizationId });
  const { data: messages } = trpc.ai.getMessages.useQuery(
    { conversationId: selectedConv || "" },
    { enabled: !!selectedConv, refetchInterval: 2000 }
  );
  const { data: usage } = trpc.ai.usage.useQuery(
    { organizationId: organizationId || "", days: 30 },
    { enabled: !!organizationId }
  );

  const createConv = trpc.ai.createConversation.useMutation({ onSuccess: (data) => { setSelectedConv(data.id); utils.ai.conversations.invalidate(); } });
  const sendMsg = trpc.ai.sendMessage.useMutation({ onSuccess: () => { utils.ai.getMessages.invalidate(); setChatInput(""); } });
  const nlToSql = trpc.ai.nlToSql.useMutation({ onSuccess: (data) => setNlResult(data) });

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  if (!organizationId) return <div className="py-12 text-center text-slate-500 dark:text-slate-400">Select an organization first</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold flex items-center gap-2"><Brain className="w-6 h-6 text-cyan-600" /> AI Analyst</h2>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs dark:text-slate-900">{usage?.totalRequests ?? 0} queries this month</Badge>
          <Badge variant="outline" className="text-xs dark:text-slate-900">${usage?.totalCost ?? "0.00"} spent</Badge>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="chat"><MessageSquare className="w-4 h-4 mr-1" /> Chat</TabsTrigger>
          <TabsTrigger value="sql"><Database className="w-4 h-4 mr-1" /> Ask Data</TabsTrigger>
          <TabsTrigger value="analysis">Analysis</TabsTrigger>
        </TabsList>

        <TabsContent value="chat" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 h-[600px]">
            {/* Conversations sidebar */}
            <Card className="lg:col-span-1">
              <CardContent className="pt-4 space-y-2">
                <Button size="sm" className="w-full" onClick={() => createConv.mutate({})}><Plus className="w-4 h-4 mr-1" /> New Chat</Button>
                <div className="space-y-1">
                  {conversations?.map(c => (
                    <button key={c.id} onClick={() => setSelectedConv(c.id)} className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${selectedConv === c.id ? "bg-blue-50 text-blue-700" : "hover:bg-slate-50"}`}>
                      {c.title}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Chat area */}
            <Card className="lg:col-span-3 flex flex-col">
              <CardContent className="flex-1 flex flex-col pt-4">
                <ScrollArea className="flex-1 pr-4" ref={scrollRef}>
                  <div className="space-y-4">
                    {!selectedConv && (
                      <div className="text-center py-12 text-slate-500 dark:text-slate-400">
                        <Sparkles className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                        <p>Start a new conversation to analyze your data</p>
                      </div>
                    )}
                    {messages?.map(m => (
                      <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[80%] px-4 py-2 rounded-lg text-sm ${m.role === "user" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-800"}`}>
                          <p className="whitespace-pre-wrap">{m.content}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
                {selectedConv && (
                  <div className="flex gap-2 mt-4 pt-4 border-t">
                    <Input placeholder="Ask about your business data..." value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => e.key === "Enter" && sendMsg.mutate({ conversationId: selectedConv, content: chatInput })} />
                    <Button aria-label="Send message" onClick={() => sendMsg.mutate({ conversationId: selectedConv, content: chatInput })} disabled={!chatInput.trim() || sendMsg.isPending}>
                      {sendMsg.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="sql" className="space-y-4">
          <Card>
            <CardContent className="pt-6 space-y-4">
              <p className="text-sm text-slate-500 dark:text-slate-400">Generate a read-only SQL draft for review. Model-authored SQL is never executed by NexusOS.</p>
              <div className="flex flex-wrap gap-2">
                <Input placeholder="e.g. What are my top 5 products by revenue?" value={nlQuestion} onChange={e => setNlQuestion(e.target.value)} onKeyDown={e => e.key === "Enter" && nlToSql.mutate({ question: nlQuestion, organizationId })} />
                <Button aria-label="Generate SQL draft" onClick={() => nlToSql.mutate({ question: nlQuestion, organizationId })} disabled={nlToSql.isPending}>
                  {nlToSql.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                </Button>
              </div>
              {nlResult && 'error' in nlResult && nlResult.error && <p className="text-sm text-red-600">{nlResult.error}</p>}
              {nlResult?.sql && (
                <div className="space-y-3">
                  <div className="bg-slate-900 text-slate-100 p-3 rounded-lg font-mono text-xs overflow-x-auto">
                    <pre>{nlResult.sql}</pre>
                  </div>
                  {nlResult.results && nlResult.results.length > 0 && (
                    <Table>
                      <TableHeader>
                        <TableRow>{Object.keys(nlResult.results[0]).map(k => <TableHead key={k}>{k}</TableHead>)}</TableRow>
                      </TableHeader>
                      <TableBody>
                        {nlResult.results.map((row, i: number) => (
                          <TableRow key={i}>{Object.values(row).map((v, j: number) => <TableCell key={j}>{String(v)}</TableCell>)}</TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analysis">
          <AIAnalysisTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function AIAnalysisTab() {
  const [text, setText] = useState("");
  const [type, setType] = useState<AnalysisType>("full");
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const analyze = trpc.ai.analyze.useMutation({ onSuccess: (data) => setResult(data) });

  const sample = `Meeting Notes - Q4 Planning
Attendees: Sarah Johnson (CEO), Mike Chen (CTO)
1. Revenue target: $2.5M
2. Product launch: Nov 1st
3. Budget: $50K for cloud upgrade
Action: Sarah to present to board by Oct 22`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-4">
        <Card>
          <CardContent className="pt-6 space-y-4">
            <Textarea value={text} onChange={e => setText(e.target.value)} placeholder="Paste text to analyze..." className="min-h-[150px]" />
            <div className="flex gap-2 flex-wrap">
              {ANALYSIS_TYPES.map(t => (
                <Button key={t} size="sm" variant={type === t ? "default" : "outline"} onClick={() => setType(t)} className="capitalize">{t}</Button>
              ))}
              <Button onClick={() => analyze.mutate({ text, type })} disabled={analyze.isPending} className="ml-auto">
                {analyze.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />} Analyze
              </Button>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setText(sample)}>Load Sample</Button>
          </CardContent>
        </Card>
        {result && (
          <Card>
            <CardContent className="pt-6">
              <pre className="text-sm bg-slate-50 p-3 rounded-lg overflow-auto">{JSON.stringify(result.result, null, 2)}</pre>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

import { useState } from 'react'
import { trpc, type RouterOutputs } from '@/providers/trpc'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Brain, Loader2, History, FileText } from 'lucide-react'

type AnalysisType = 'full' | 'summary' | 'entities' | 'sentiment' | 'actions'
type AnalysisResponse = RouterOutputs['ai']['analyze']
type AnalysisHistoryResponse = { id: string; type: string; result: unknown }

const ANALYSIS_TYPES: { value: AnalysisType; label: string }[] = [
  { value: 'full', label: 'Full Analysis' },
  { value: 'summary', label: 'Summary' },
  { value: 'entities', label: 'Entities' },
  { value: 'sentiment', label: 'Sentiment' },
  { value: 'actions', label: 'Action Items' },
]

export default function AIAnalysis() {
  const [text, setText] = useState('')
  const [type, setType] = useState<AnalysisType>('full')
  const [result, setResult] = useState<AnalysisResponse | AnalysisHistoryResponse | null>(null)

  const utils = trpc.useUtils()
  const analyze = trpc.ai.analyze.useMutation({
    onSuccess: (data) => {
      setResult(data)
      utils.ai.history.invalidate()
    },
  })
  const { data: history } = trpc.ai.history.useQuery()

  const handleAnalyze = () => {
    if (!text.trim()) return
    analyze.mutate({ text, type })
  }

  const sampleText = `Meeting Notes - Q4 Planning
Date: October 15, 2026
Attendees: Sarah Johnson (CEO), Mike Chen (CTO), Lisa Park (CFO)

Key Discussion Points:
1. Revenue target for Q4 increased to $2.5M (up from $2M)
2. New product launch scheduled for November 1st - needs 3 more engineers
3. Budget approval needed for cloud infrastructure upgrade ($50K)
4. Customer churn rate at 8% - action required by Lisa to investigate
5. Partnership with TechFlow Inc being negotiated - Mike to follow up by Oct 20

Action Items:
- Sarah: Present revised revenue plan to board by Oct 22
- Mike: Hire 3 engineers and prepare product launch timeline
- Lisa: Analyze churn data and present findings by Oct 25
- All: Review partnership terms before next meeting`

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Brain className="w-6 h-6 text-cyan-600" /> AI Analysis
        </h2>
        <p className="text-slate-500">Analyze unstructured text with AI — extract insights, entities, sentiment, and action items</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Input Text</CardTitle>
              <CardDescription>Paste any unstructured text — meeting notes, emails, documents, feedback</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste your text here..."
                className="min-h-[200px] resize-y"
              />
              <div className="flex items-center gap-4 flex-wrap">
                <div className="flex gap-2 flex-wrap">
                  {ANALYSIS_TYPES.map(t => (
                    <Button
                      key={t.value}
                      size="sm"
                      variant={type === t.value ? 'default' : 'outline'}
                      onClick={() => setType(t.value)}
                    >
                      {t.label}
                    </Button>
                  ))}
                </div>
                <Button
                  onClick={handleAnalyze}
                  disabled={analyze.isPending || !text.trim()}
                  className="ml-auto"
                >
                  {analyze.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Analyzing...</> : 'Analyze'}
                </Button>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setText(sampleText)} className="text-xs">
                <FileText className="w-3 h-3 mr-1" /> Load Sample
              </Button>
            </CardContent>
          </Card>

          {result && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Analysis Result</CardTitle>
                <div className="flex gap-2 mt-2">
                  <Badge variant="outline">{result.type}</Badge>
                  <Badge variant="secondary" className="font-mono text-xs">{result.id.slice(0, 8)}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <ResultDisplay result={result.result} type={result.type} />
              </CardContent>
            </Card>
          )}
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <History className="w-4 h-4" /> Recent Analyses
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 max-h-[600px] overflow-y-auto">
              {history?.length === 0 && <p className="text-sm text-slate-400">No analyses yet</p>}
              {history?.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-lg border hover:bg-slate-50 cursor-pointer transition-colors"
                  onClick={() => setResult({ id: h.id, type: h.type, result: h.result })}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="outline" className="text-xs">{h.type}</Badge>
                    <span className="text-xs text-slate-400">{new Date(h.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-sm text-slate-600 line-clamp-2">{h.textPreview}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

interface AnalysisResult {
  raw?: string
  parseError?: boolean
  summary?: string
  topics?: string[]
  wordCount?: number
  readingTime?: number
  entities?: { type: string; name: string; context?: string }[]
  sentiment?: { overall: string; score: number; keyPhrases?: string[] }
  actions?: { action: string; assignee?: string; deadline?: string; priority?: string }[]
}

function ResultDisplay({ result, type }: { result: unknown; type: string }) {
  if (type === 'summary') {
    return <p className="text-sm leading-relaxed whitespace-pre-wrap">{typeof result === 'string' ? result : JSON.stringify(result)}</p>
  }

  let parsed: unknown = result
  if (typeof parsed === 'string') {
    const text = parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      return <pre className="text-xs bg-slate-100 p-3 rounded-lg overflow-auto">{text}</pre>
    }
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return <pre className="text-xs bg-slate-100 p-3 rounded-lg overflow-auto">{String(parsed)}</pre>
  }
  const data = parsed as AnalysisResult

  if (data.raw && data.parseError) {
    return <pre className="text-xs bg-slate-100 p-3 rounded-lg overflow-auto">{data.raw}</pre>
  }

  return (
    <Tabs defaultValue="summary" className="w-full">
      <TabsList className="grid w-full grid-cols-4">
        <TabsTrigger value="summary">Summary</TabsTrigger>
        <TabsTrigger value="entities">Entities</TabsTrigger>
        <TabsTrigger value="sentiment">Sentiment</TabsTrigger>
        <TabsTrigger value="actions">Actions</TabsTrigger>
      </TabsList>
      <TabsContent value="summary" className="mt-4">
        <p className="text-sm leading-relaxed">{data.summary || 'No summary available'}</p>
        {data.topics && (
          <div className="mt-3 flex flex-wrap gap-2">
            {data.topics.map((t: string, i: number) => <Badge key={i} variant="secondary">{t}</Badge>)}
          </div>
        )}
        {data.wordCount && (
          <p className="text-xs text-slate-400 mt-3">Words: {data.wordCount} &middot; Reading time: {data.readingTime} min</p>
        )}
      </TabsContent>
      <TabsContent value="entities" className="mt-4">
        {data.entities?.length === 0 ? <p className="text-sm text-slate-400">No entities found</p> : (
          <div className="space-y-2">
            {data.entities?.map((e, i: number) => (
              <div key={i} className="flex items-center gap-3 p-2 rounded bg-slate-50">
                <Badge variant="outline" className="text-xs shrink-0">{e.type}</Badge>
                <span className="text-sm font-medium">{e.name}</span>
                <span className="text-xs text-slate-400 truncate">{e.context}</span>
              </div>
            ))}
          </div>
        )}
      </TabsContent>
      <TabsContent value="sentiment" className="mt-4">
        {data.sentiment ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Badge variant={data.sentiment.overall === 'positive' ? 'default' : data.sentiment.overall === 'negative' ? 'destructive' : 'secondary'}>
                {data.sentiment.overall}
              </Badge>
              <span className="text-sm">Score: {data.sentiment.score}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.sentiment.keyPhrases?.map((p: string, i: number) => <Badge key={i} variant="outline">{p}</Badge>)}
            </div>
          </div>
        ) : <p className="text-sm text-slate-400">No sentiment data</p>}
      </TabsContent>
      <TabsContent value="actions" className="mt-4">
        {data.actions?.length === 0 ? <p className="text-sm text-slate-400">No action items found</p> : (
          <div className="space-y-2">
            {data.actions?.map((a, i: number) => (
              <div key={i} className="p-3 rounded-lg border border-slate-200">
                <p className="text-sm font-medium">{a.action}</p>
                <div className="flex gap-3 mt-1 text-xs text-slate-500">
                  {a.assignee && <span>Assignee: {a.assignee}</span>}
                  {a.deadline && <span>Due: {a.deadline}</span>}
                  {a.priority && <Badge variant={a.priority === 'high' ? 'destructive' : a.priority === 'medium' ? 'secondary' : 'outline'} className="text-xs">{a.priority}</Badge>}
                </div>
              </div>
            ))}
          </div>
        )}
      </TabsContent>
    </Tabs>
  )
}

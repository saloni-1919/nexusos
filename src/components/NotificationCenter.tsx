import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Radio } from "lucide-react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/providers/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export default function NotificationCenter() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [live, setLive] = useState(false);
  const { data: notifications = [] } = trpc.notification.list.useQuery({ limit: 20 }, { enabled: isAuthenticated });
  const { data: unread } = trpc.notification.unreadCount.useQuery(undefined, { enabled: isAuthenticated });
  const invalidate = useCallback(() => { void utils.notification.list.invalidate(); void utils.notification.unreadCount.invalidate(); }, [utils]);
  const markRead = trpc.notification.markRead.useMutation({ onSuccess: invalidate });
  const markAll = trpc.notification.markAllRead.useMutation({ onSuccess: invalidate });

  useEffect(() => {
    if (!isAuthenticated) return;
    const stream = new EventSource(`${API_BASE}/api/notifications/stream`, { withCredentials: true });
    const connected = () => setLive(true);
    const disconnected = () => setLive(false);
    const received = (event: MessageEvent) => {
      try {
        const notification = JSON.parse(event.data) as { title: string; body?: string; type: string };
        toast(notification.title, { description: notification.body });
        invalidate();
      } catch { /* Ignore malformed events and keep the stream alive. */ }
    };
    stream.addEventListener("connected", connected);
    stream.addEventListener("notification", received);
    stream.onerror = disconnected;
    return () => { stream.removeEventListener("connected", connected); stream.removeEventListener("notification", received); stream.close(); };
  }, [isAuthenticated, invalidate]);

  return <DropdownMenu>
    <DropdownMenuTrigger asChild><button className="relative p-2 hover:bg-slate-100 rounded-md" aria-label={`Notifications${unread?.count ? `, ${unread.count} unread` : ""}`}>
      <Bell className="w-5 h-5 text-slate-600" />{Boolean(unread?.count) && <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 grid place-items-center rounded-full bg-red-600 text-white text-[10px]">{Number(unread?.count) > 99 ? "99+" : unread?.count}</span>}
    </button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
      <div className="flex items-center px-3 py-2"><DropdownMenuLabel className="px-0">Notifications</DropdownMenuLabel><span className={`ml-auto flex items-center gap-1 text-[11px] ${live ? "text-emerald-600" : "text-slate-400"}`}><Radio className="w-3 h-3" />{live ? "Live" : "Reconnecting"}</span></div>
      <div className="px-3 pb-2 flex items-center"><span className="text-xs text-slate-500">{unread?.count ?? 0} unread</span>{notifications.some((notification) => !notification.isRead) && <Button variant="ghost" size="sm" className="ml-auto h-7 text-xs" onClick={() => markAll.mutate()}><CheckCheck className="w-3.5 h-3.5 mr-1" />Mark all read</Button>}</div>
      <DropdownMenuSeparator className="m-0" />
      <div className="max-h-96 overflow-y-auto">{notifications.length ? notifications.map((notification) => <DropdownMenuItem key={notification.id} className="flex items-start gap-3 px-3 py-3 cursor-pointer" onClick={() => {
        if (!notification.isRead) markRead.mutate({ id: notification.id });
        if (notification.actionUrl?.startsWith("/")) navigate(notification.actionUrl);
      }}><span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${notification.isRead ? "bg-transparent" : notification.type === "error" ? "bg-red-500" : "bg-blue-600"}`} /><div className="min-w-0 flex-1"><div className="flex gap-2"><p className={`text-sm truncate ${notification.isRead ? "text-slate-600" : "font-medium text-slate-900"}`}>{notification.title}</p><Badge variant="outline" className="ml-auto text-[9px] shrink-0">{notification.category}</Badge></div>{notification.body && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{notification.body}</p>}<p className="text-[11px] text-slate-400 mt-1">{new Date(notification.createdAt).toLocaleString()}</p></div></DropdownMenuItem>) : <p className="px-3 py-8 text-center text-sm text-slate-400">No notifications yet</p>}</div>
    </DropdownMenuContent>
  </DropdownMenu>;
}

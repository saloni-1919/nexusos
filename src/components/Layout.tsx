import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "@/providers/auth";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  LayoutDashboard, Package, Truck, ClipboardList, BarChart3, Brain, Users, BookOpen, Database, GitBranch,
  Settings, Bell, Search, ChevronLeft, ChevronRight, Moon, Sun,
  LogOut, User, Building2, Layers, Shield, Home, Menu, X,
  Command, Sparkles,
} from "lucide-react";

const mainNav = [
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/products", label: "Products", icon: Package },
  { path: "/suppliers", label: "Suppliers", icon: Truck },
  { path: "/customers", label: "Customers", icon: Users },
  { path: "/finance", label: "Finance", icon: BookOpen },
  { path: "/orders", label: "Orders", icon: ClipboardList },
  { path: "/data", label: "Data", icon: Database },
  { path: "/analytics", label: "Analytics", icon: BarChart3 },
  { path: "/workflows", label: "Workflows", icon: GitBranch },
  { path: "/ai-analysis", label: "AI Analysis", icon: Brain },
];

export default function Layout() {
  const { user, organizations, workspaces, organizationId, workspaceId, isSuperAdmin,
          logout, switchOrganization, switchWorkspace } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  // Keyboard shortcut for command palette
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandOpen(o => !o);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const currentOrg = organizations.find(o => o.id === organizationId);
  const currentWs = workspaces.find(w => w.id === workspaceId);

  const activePath = location.pathname;

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className={cn("min-h-screen flex bg-slate-50", darkMode && "dark")}>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed lg:static inset-y-0 left-0 z-50 bg-slate-900 text-white flex flex-col transition-all duration-300",
        collapsed ? "w-16" : "w-64",
        mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        {/* Header */}
        <div className="h-14 flex items-center px-4 border-b border-slate-800">
          <Link to="/dashboard" className="flex items-center gap-2 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            {!collapsed && <span className="font-bold text-lg tracking-tight whitespace-nowrap">NexusOS</span>}
          </Link>
          <button onClick={() => setMobileOpen(false)} className="ml-auto lg:hidden">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workspace / Org Switcher */}
        {!collapsed && (
          <div className="px-3 py-3 border-b border-slate-800 space-y-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-800 text-left text-sm">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">{currentOrg?.name || "Select Organization"}</span>
                  <ChevronRight className="w-3 h-3 ml-auto text-slate-500" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel>Organizations</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {organizations.map(org => (
                  <DropdownMenuItem key={org.id} onClick={() => switchOrganization(org.id)} className="cursor-pointer">
                    <div className="flex items-center gap-2">
                      <div className={cn("w-2 h-2 rounded-full", org.id === organizationId ? "bg-blue-500" : "bg-slate-300")} />
                      <span className="truncate">{org.name}</span>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {workspaces.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-800 text-left text-sm">
                    <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{currentWs?.name || "Select Workspace"}</span>
                    <ChevronRight className="w-3 h-3 ml-auto text-slate-500" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {workspaces.map(ws => (
                    <DropdownMenuItem key={ws.id} onClick={() => switchWorkspace(ws.id)} className="cursor-pointer">
                      <div className={cn("w-2 h-2 rounded-full mr-2", ws.id === workspaceId ? "bg-blue-500" : "bg-slate-300")} />
                      {ws.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}

        {/* Main Navigation */}
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
          {mainNav.map(item => {
            const Icon = item.icon;
            const active = activePath === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                )}
                title={collapsed ? item.label : undefined}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}

          {isSuperAdmin && (
            <Link
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors mt-4",
                activePath === "/admin"
                  ? "bg-amber-600 text-white"
                  : "text-amber-300 hover:bg-slate-800 hover:text-amber-200"
              )}
              title={collapsed ? "Admin" : undefined}
            >
              <Shield className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Admin Panel</span>}
            </Link>
          )}
        </nav>

        {/* Bottom Actions */}
        <div className="p-2 border-t border-slate-800 space-y-1">
          <button
            onClick={() => setCommandOpen(true)}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            title={collapsed ? "Command Palette" : undefined}
          >
            <Command className="w-4 h-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Command</span>
                <kbd className="text-xs bg-slate-800 px-1.5 py-0.5 rounded">⌘K</kbd>
              </>
            )}
          </button>

          <button
            onClick={() => setDarkMode(!darkMode)}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
            title={collapsed ? "Toggle Theme" : undefined}
          >
            {darkMode ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
            {!collapsed && <span>{darkMode ? "Light Mode" : "Dark Mode"}</span>}
          </button>

          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex w-full items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4 shrink-0" /> : <ChevronLeft className="w-4 h-4 shrink-0" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 flex items-center px-4 gap-4 sticky top-0 z-30">
          <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 -ml-2 hover:bg-slate-100 rounded-md">
            <Menu className="w-5 h-5" />
          </button>

          {/* Breadcrumb */}
          <nav className="hidden md:flex items-center text-sm text-slate-500">
            <Link to="/dashboard" className="hover:text-slate-900">NexusOS</Link>
            {activePath !== "/dashboard" && (
              <>
                <span className="mx-2">/</span>
                <span className="text-slate-900 font-medium capitalize">{activePath.replace("/", "").replace("-", " ")}</span>
              </>
            )}
          </nav>

          <div className="flex-1" />

          {/* Search */}
          <button
            onClick={() => setCommandOpen(true)}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 text-sm text-slate-400 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>Search...</span>
            <kbd className="text-xs bg-white px-1.5 py-0.5 rounded border">⌘K</kbd>
          </button>

          {/* Notifications */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="relative p-2 hover:bg-slate-100 rounded-md">
                <Bell className="w-5 h-5 text-slate-600" />
                <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
              <DropdownMenuLabel>Notifications</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <div className="px-3 py-6 text-center text-sm text-slate-400">
                No new notifications
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* User Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 p-1 hover:bg-slate-100 rounded-md">
                <Avatar className="w-8 h-8">
                  <AvatarFallback className="bg-blue-600 text-white text-xs">
                    {user?.name?.split(" ").map(n => n[0]).join("").toUpperCase() || user?.email?.[0].toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden md:block text-left">
                  <p className="text-sm font-medium leading-none">{user?.name || user?.email}</p>
                  <p className="text-xs text-slate-500">{currentOrg?.name}</p>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>My Account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate("/dashboard")}>
                <User className="w-4 h-4 mr-2" /> Profile
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/dashboard")}>
                <Settings className="w-4 h-4 mr-2" /> Settings
              </DropdownMenuItem>
              {isSuperAdmin && (
                <DropdownMenuItem onClick={() => navigate("/admin")}>
                  <Shield className="w-4 h-4 mr-2" /> Admin Panel
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout} className="text-red-600">
                <LogOut className="w-4 h-4 mr-2" /> Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {/* Command Palette */}
      {commandOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[20vh]" onClick={() => setCommandOpen(false)}>
          <div className="bg-white rounded-xl shadow-2xl border w-full max-w-lg overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 px-4 py-3 border-b">
              <Search className="w-5 h-5 text-slate-400" />
              <input
                autoFocus
                placeholder="Search commands, pages, resources..."
                className="flex-1 outline-none text-sm"
                onKeyDown={e => { if (e.key === "Escape") setCommandOpen(false); }}
              />
              <kbd className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">ESC</kbd>
            </div>
            <div className="p-2 max-h-80 overflow-y-auto">
              <p className="text-xs text-slate-400 px-3 py-2">Navigation</p>
              {mainNav.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    onClick={() => { navigate(item.path); setCommandOpen(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-md hover:bg-slate-100 text-left text-sm"
                  >
                    <Icon className="w-4 h-4 text-slate-500" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { Outlet } from "react-router";

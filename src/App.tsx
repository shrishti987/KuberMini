import React, { useState, useEffect, useRef } from "react";
import { 
  Server, Cpu, Layers, Activity, Terminal as TerminalIcon, Play, Square, 
  RefreshCw, Flame, Database, Shield, FileText, Network, Plus, Minus, 
  Clock, User, Send, CheckCircle, XCircle, AlertCircle, BookOpen, Code, 
  ArrowRight, HelpCircle, Info, ChevronRight, FileCode
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { 
  ClusterState, ClusterNode, Pod, Deployment, ClusterService, ClusterStats, UserRole, UserSession 
} from "./types";
import { 
  systemArchitecture, folderStructure, milestones, codeModules, deploymentGuide 
} from "./devopsDocs";

export default function App() {
  // Navigation tabs
  const [activeTab, setActiveTab] = useState<"dashboard" | "yaml" | "docs">("dashboard");
  const [docSubTab, setDocSubTab] = useState<"architecture" | "structure" | "code" | "deploy">("architecture");
  const [selectedCodeModule, setSelectedCodeModule] = useState(0);

  // Cluster states polled from server
  const [cluster, setCluster] = useState<ClusterState | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Selection states
  const [selectedPod, setSelectedPod] = useState<Pod | null>(null);
  const [selectedPodLogs, setSelectedPodLogs] = useState<string>("");
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [logsTimer, setLogsTimer] = useState<any>(null);

  // Form states
  const [newDeployForm, setNewDeployForm] = useState({
    name: "payment-api",
    image: "node:18-alpine",
    replicas: 2,
    port: 8080
  });
  const [showDeployModal, setShowDeployModal] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // YAML Editor state
  const [yamlContent, setYamlContent] = useState<string>(`apiVersion: apps/v1
kind: Deployment
metadata:
  name: order-processor
  namespace: default
  labels:
    app: order-processor
    tier: worker
spec:
  replicas: 3
  selector:
    matchLabels:
      app: order-processor
  template:
    metadata:
      labels:
        app: order-processor
    spec:
      containers:
      - name: processor
        image: python:3.9-slim
        ports:
        - containerPort: 5000
        resources:
          limits:
            cpu: "200m"
            memory: "256Mi"
`);

  // CLI / Terminal states
  const [terminalInput, setTerminalInput] = useState<string>("");
  const [terminalHistory, setTerminalHistory] = useState<Array<{ cmd: string; out: string }>>([
    { cmd: "system-init", out: "KubeMini Sandbox Console v1.0.0 initialized.\nConnected to Master Node: kube-control-plane.\nAll 3 worker nodes are in Ready status.\n\nType 'kubectl help' to view available cluster commands, or simply type a direct question (e.g., 'what is service discovery?') to chat with the Gemini AI DevOps Expert!" }
  ]);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  // Poll cluster state
  const fetchClusterState = async () => {
    try {
      const res = await fetch("/api/cluster/state");
      if (!res.ok) throw new Error("API server unreachable");
      const data = await res.json();
      setCluster(data);
      setError(null);

      // Refresh currently selected pod state
      if (selectedPod) {
        const updated = data.pods.find((p: Pod) => p.id === selectedPod.id);
        if (updated) {
          setSelectedPod(updated);
        } else {
          // Pod was deleted
          setSelectedPod(null);
          setSelectedPodLogs("Pod terminated or rescheduled.");
        }
      }
    } catch (err: any) {
      setError("Cluster connection failed. Confirming Express backend process starts on port 3000...");
    }
  };

  useEffect(() => {
    fetchClusterState();
    const interval = setInterval(fetchClusterState, 1000);
    return () => clearInterval(interval);
  }, [selectedPod]);

  // Fetch Pod Logs
  const fetchLogs = async (podId: string) => {
    setLoadingLogs(true);
    try {
      const res = await fetch(`/api/cluster/logs/${podId}`);
      const data = await res.json();
      setSelectedPodLogs(data.logs || "No logs available.");
    } catch (err) {
      setSelectedPodLogs("Error fetching logs from controller.");
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleSelectPod = (pod: Pod) => {
    setSelectedPod(pod);
    fetchLogs(pod.id);
  };

  // Switch Roles (RBAC Simulation)
  const handleRoleChange = async (role: UserRole) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, username: `${role}-user` })
      });
      const data = await res.json();
      triggerAlert(`RBAC Session Changed: Logged in as ${data.session.role.toUpperCase()}`);
      fetchClusterState();
    } catch (err) {
      console.error(err);
    }
  };

  // Scale deployment
  const handleScale = async (name: string, replicas: number) => {
    try {
      const res = await fetch("/api/cluster/scale", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-context": JSON.stringify(cluster?.session)
        },
        body: JSON.stringify({ name, replicas })
      });
      const data = await res.json();
      if (data.error) {
        triggerAlert(`Error: ${data.message || data.error}`);
      } else {
        triggerAlert(data.message);
      }
    } catch (err) {
      triggerAlert("Scale instruction failed.");
    }
  };

  // Deploy App
  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/cluster/deploy", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-context": JSON.stringify(cluster?.session)
        },
        body: JSON.stringify(newDeployForm)
      });
      const data = await res.json();
      if (data.error) {
        triggerAlert(`Error: ${data.message || data.error}`);
      } else {
        triggerAlert(`deployment.apps/${newDeployForm.name} created successfully.`);
        setShowDeployModal(false);
      }
    } catch (err) {
      triggerAlert("Deployment failed.");
    }
  };

  // Update Image (Trigger Rolling Update)
  const handleUpdateImage = async (name: string, currentImage: string) => {
    const nextImage = currentImage.includes("alpine") ? "nginx:latest" : "nginx:alpine";
    try {
      const res = await fetch("/api/cluster/update-image", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-context": JSON.stringify(cluster?.session)
        },
        body: JSON.stringify({ name, image: nextImage })
      });
      const data = await res.json();
      if (data.error) {
        triggerAlert(`Error: ${data.message || data.error}`);
      } else {
        triggerAlert(`Rolling update initiated: ${data.message}`);
      }
    } catch (err) {
      triggerAlert("Image update failed.");
    }
  };

  // Crash pod injector
  const handleCrashPod = async (podId: string) => {
    try {
      const res = await fetch("/api/cluster/crash-pod", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ podId })
      });
      const data = await res.json();
      triggerAlert(data.message);
      fetchClusterState();
    } catch (err) {
      triggerAlert("Crash injection failed.");
    }
  };

  // Restart Pod
  const handleRestartPod = async (podId: string) => {
    try {
      const res = await fetch("/api/cluster/restart-pod", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-context": JSON.stringify(cluster?.session)
        },
        body: JSON.stringify({ podId })
      });
      const data = await res.json();
      if (data.error) {
        triggerAlert(`Error: ${data.message || data.error}`);
      } else {
        triggerAlert(data.message);
      }
    } catch (err) {
      triggerAlert("Restart request failed.");
    }
  };

  // Delete Pod
  const handleDeletePod = async (podId: string) => {
    try {
      const res = await fetch("/api/cluster/delete-pod", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-context": JSON.stringify(cluster?.session)
        },
        body: JSON.stringify({ podId })
      });
      const data = await res.json();
      if (data.error) {
        triggerAlert(`Error: ${data.message || data.error}`);
      } else {
        triggerAlert(data.message);
      }
    } catch (err) {
      triggerAlert("Delete request failed.");
    }
  };

  // Load Balancer Request Burst
  const handleBurstTraffic = async (serviceName: string) => {
    try {
      const res = await fetch("/api/cluster/send-traffic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceName, count: 40 })
      });
      const data = await res.json();
      triggerAlert(data.message);
    } catch (err) {
      console.error(err);
    }
  };

  // Submit YAML config
  const handleApplyYaml = async () => {
    try {
      const res = await fetch("/api/cluster/apply-yaml", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-user-context": JSON.stringify(cluster?.session)
        },
        body: JSON.stringify({ yaml: yamlContent })
      });
      const data = await res.json();
      if (data.error) {
        triggerAlert(`Error: ${data.error}`);
      } else {
        triggerAlert(data.message);
        setActiveTab("dashboard");
      }
    } catch (err) {
      triggerAlert("Failed to apply YAML file configurations.");
    }
  };

  // Submit CLI command
  const handleTerminalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;

    const cmd = terminalInput;
    setTerminalInput("");

    // optimistic terminal logging
    setTerminalHistory(prev => [...prev, { cmd, out: "Analyzing system state... executing orchestration instruction..." }]);

    try {
      const res = await fetch("/api/cluster/kubectl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: cmd })
      });
      const data = await res.json();
      
      setTerminalHistory(prev => {
        // Replace last element with the real result
        const copy = [...prev];
        copy[copy.length - 1] = { cmd, out: data.output };
        return copy;
      });
    } catch (err) {
      setTerminalHistory(prev => {
        const copy = [...prev];
        copy[copy.length - 1] = { cmd, out: "Error communicating with KubeMini controller API. Check backend connectivity." };
        return copy;
      });
    }
  };

  // Scroll terminal to bottom
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [terminalHistory]);

  const triggerAlert = (msg: string) => {
    setActionMessage(msg);
    setTimeout(() => {
      setActionMessage(null);
    }, 4500);
  };

  const getPodStatusColor = (status: Pod["status"]) => {
    switch (status) {
      case "Running": return "bg-green-500 border-green-400 text-green-100";
      case "Pending": return "bg-amber-500 border-amber-400 text-amber-100 animate-pulse";
      case "Crashed": return "bg-red-500 border-red-400 text-red-100";
      case "Terminating": return "bg-gray-500 border-gray-400 text-gray-200 animate-pulse";
      default: return "bg-slate-500 border-slate-400 text-slate-100";
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0C10] text-slate-300 antialiased font-sans text-sm selection:bg-blue-600/30 selection:text-white">
      
      {/* Top Banner Status message */}
      <AnimatePresence>
        {actionMessage && (
          <motion.div 
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 bg-blue-950/90 border border-blue-500/30 text-blue-100 px-6 py-3 rounded-lg shadow-xl backdrop-blur-md flex items-center gap-3 font-medium text-xs font-mono"
          >
            <Info className="w-4 h-4 text-blue-400 animate-pulse" />
            <span>{actionMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Grid Header */}
      <header className="border-b border-slate-800 bg-[#0D1117]/95 backdrop-blur-sm sticky top-0 z-40 px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-tr from-blue-600 to-indigo-500 p-2.5 rounded-lg glow-blue">
            <Layers className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 id="brand-title" className="text-lg font-bold tracking-tight text-white font-sans">KubeMini</h1>
              <span className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] px-2 py-0.5 rounded-full font-mono uppercase font-bold animate-pulse">
                cluster active
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono">Declarative Deployment Sandbox & Control Loop Engine</p>
          </div>
        </div>

        {/* Global Nav Tabs */}
        <div className="flex bg-[#0A0C10] border border-slate-800 p-1 rounded-lg">
          <button 
            id="tab-dashboard"
            onClick={() => setActiveTab("dashboard")}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium tracking-tight transition-all duration-200 ${activeTab === "dashboard" ? "bg-blue-600 text-white font-semibold shadow-sm" : "text-slate-400 hover:text-white hover:bg-slate-800/30"}`}
          >
            <Server className="w-3.5 h-3.5" />
            Cluster Control
          </button>
          <button 
            id="tab-yaml"
            onClick={() => setActiveTab("yaml")}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium tracking-tight transition-all duration-200 ${activeTab === "yaml" ? "bg-blue-600 text-white font-semibold shadow-sm" : "text-slate-400 hover:text-white hover:bg-slate-800/30"}`}
          >
            <Code className="w-3.5 h-3.5" />
            YAML Declarative Editor
          </button>
          <button 
            id="tab-docs"
            onClick={() => setActiveTab("docs")}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium tracking-tight transition-all duration-200 ${activeTab === "docs" ? "bg-blue-600 text-white font-semibold shadow-sm" : "text-slate-400 hover:text-white hover:bg-slate-800/30"}`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            DevOps Architecture Guide
          </button>
        </div>

        {/* Authentication & RBAC Policy Switcher */}
        <div className="flex items-center gap-3 bg-[#0A0C10] border border-slate-800 px-4 py-2 rounded-lg">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-indigo-400" />
            <span className="text-xs text-slate-400 font-mono">RBAC User:</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-indigo-500 animate-pulse" />
            <select 
              id="rbac-role-selector"
              value={cluster?.session.role || UserRole.ADMIN}
              onChange={(e) => handleRoleChange(e.target.value as UserRole)}
              className="bg-[#0D1117] border border-slate-800 text-indigo-200 rounded text-xs py-1 px-2 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer font-medium"
            >
              <option value={UserRole.ADMIN}>Admin (Full Access)</option>
              <option value={UserRole.OPERATOR}>Operator (Write Deployments)</option>
              <option value={UserRole.GUEST}>Guest (Read-Only CLI)</option>
            </select>
          </div>
        </div>
      </header>

      {/* Main App Content Area */}
      {error ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
          <AlertCircle className="w-16 h-16 text-amber-500 mb-4 animate-bounce" />
          <h2 className="text-xl font-bold text-white mb-2">Connecting to Cluster API Server...</h2>
          <p className="text-slate-400 max-w-md text-sm mb-4">{error}</p>
          <div className="flex gap-4">
            <button 
              onClick={() => fetchClusterState()}
              className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 rounded text-xs font-semibold flex items-center gap-2 shadow-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry Sync
            </button>
          </div>
        </div>
      ) : !cluster ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-slate-400 font-mono text-xs">Bootstrapping virtual container host runtimes...</p>
        </div>
      ) : (
        <main className="flex-1 p-6 flex flex-col gap-6 max-w-[1700px] w-full mx-auto">
          
          {/* DASHBOARD TAB VIEW */}
          {activeTab === "dashboard" && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              
              {/* Left Side: Telemetry Metrics & Cluster Visualization map (7 cols) */}
              <div className="xl:col-span-8 flex flex-col gap-6">
                
                {/* 1. Quick Cluster Telemetry Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  
                  {/* CPU Metrics card */}
                  <div className="bg-[#0D1117] border border-slate-800 p-4 rounded-lg flex items-center justify-between shadow-md">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-blue-500/10 rounded border border-blue-500/20">
                        <Cpu className="w-5 h-5 text-blue-400" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Cluster CPU Load</p>
                        <h4 className="text-lg font-bold text-white font-mono mt-0.5">
                          {cluster.stats.usedCpu} <span className="text-xs text-slate-500 font-normal">/ {cluster.stats.totalCpu} Cores</span>
                        </h4>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs text-blue-400 font-semibold bg-blue-500/10 px-2 py-0.5 rounded">
                      {Math.floor((cluster.stats.usedCpu / cluster.stats.totalCpu) * 100)}%
                    </div>
                  </div>

                  {/* RAM Metrics card */}
                  <div className="bg-[#0D1117] border border-slate-800 p-4 rounded-lg flex items-center justify-between shadow-md">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-indigo-500/10 rounded border border-indigo-500/20">
                        <Database className="w-5 h-5 text-indigo-400" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Allocated RAM</p>
                        <h4 className="text-lg font-bold text-white font-mono mt-0.5">
                          {cluster.stats.usedMemory} <span className="text-xs text-slate-500 font-normal">/ {cluster.stats.totalMemory} MB</span>
                        </h4>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs text-indigo-400 font-semibold bg-indigo-500/10 px-2 py-0.5 rounded">
                      {Math.floor((cluster.stats.usedMemory / cluster.stats.totalMemory) * 100)}%
                    </div>
                  </div>

                  {/* QPS Traffic Metrics card */}
                  <div className="bg-[#0D1117] border border-slate-800 p-4 rounded-lg flex items-center justify-between shadow-md">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-emerald-500/10 rounded border border-emerald-500/20">
                        <Activity className="w-5 h-5 text-emerald-400 animate-pulse" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Ingress Traffic</p>
                        <h4 className="text-lg font-bold text-white font-mono mt-0.5">
                          {cluster.stats.requestRate} <span className="text-xs text-slate-500 font-normal">QPS</span>
                        </h4>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs text-emerald-400 font-semibold bg-emerald-500/10 px-1 py-0.5 rounded text-[10px]">
                      LIVE
                    </div>
                  </div>

                  {/* Running Pods Count */}
                  <div className="bg-[#0D1117] border border-slate-800 p-4 rounded-lg flex items-center justify-between shadow-md">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-purple-500/10 rounded border border-purple-500/20">
                        <Layers className="w-5 h-5 text-purple-400" />
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Active Pods</p>
                        <h4 className="text-lg font-bold text-white font-mono mt-0.5">
                          {cluster.pods.length} <span className="text-xs text-slate-500 font-normal">Running</span>
                        </h4>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs text-purple-400 font-semibold bg-purple-500/10 px-2 py-0.5 rounded">
                      {cluster.pods.filter(p => p.status === "Running").length} ready
                    </div>
                  </div>

                </div>

                {/* 2. Graphical Topology Map: Master Node and Worker Nodes */}
                <div className="bg-[#0D1117] border border-slate-800 rounded-lg p-5 shadow-md">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <Network className="w-5 h-5 text-blue-400" />
                      <h3 className="text-sm font-bold text-white">Cluster Worker Topology Node Map</h3>
                    </div>
                    <span className="text-slate-400 font-mono text-xs flex items-center gap-1.5 bg-[#0A0C10] border border-slate-800 px-3 py-1 rounded-md">
                      <Clock className="w-3.5 h-3.5" /> Tick: 1.5s Scheduler Sync
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
                    
                    {/* Master Node (Control Plane Card) */}
                    <div className="bg-[#0A0C10] border border-indigo-500/30 rounded-lg p-4 flex flex-col justify-between glow-indigo relative overflow-hidden">
                      <div className="absolute top-0 right-0 bg-indigo-500/10 text-indigo-400 px-2 py-0.5 text-[8px] font-mono font-bold uppercase rounded-bl-lg">
                        master
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <Server className="w-4 h-4 text-indigo-400 animate-pulse" />
                          <h4 className="text-xs font-bold font-mono text-slate-200">kube-control-plane</h4>
                        </div>
                        <p className="text-slate-500 text-[10px] font-mono">IP: 192.168.1.10</p>
                      </div>

                      <div className="mt-4 border-t border-slate-800 pt-3 flex flex-col gap-2">
                        <div className="text-xs flex items-center justify-between text-slate-400">
                          <span>API Server</span>
                          <span className="text-[10px] text-green-400 font-bold bg-green-500/10 px-1.5 py-0.2 rounded font-mono">OK</span>
                        </div>
                        <div className="text-xs flex items-center justify-between text-slate-400">
                          <span>Scheduler</span>
                          <span className="text-[10px] text-green-400 font-bold bg-green-500/10 px-1.5 py-0.2 rounded font-mono">OK</span>
                        </div>
                        <div className="text-xs flex items-center justify-between text-slate-400">
                          <span>Controller</span>
                          <span className="text-[10px] text-green-400 font-bold bg-green-500/10 px-1.5 py-0.2 rounded font-mono">OK</span>
                        </div>
                      </div>
                    </div>

                    {/* Worker Nodes Cards */}
                    {cluster.nodes.filter(n => n.role === "worker").map((node) => {
                      const allocatedPods = cluster.pods.filter(p => p.nodeName === node.name);
                      const cpuPercent = Math.floor((node.cpuUsed / node.cpuAllocatable) * 100);
                      const memPercent = Math.floor((node.memoryUsed / node.memoryAllocatable) * 100);

                      return (
                        <div 
                          key={node.id} 
                          className="bg-[#0A0C10] border border-slate-800 rounded-lg p-4 flex flex-col justify-between relative hover:border-slate-700 transition-all duration-200"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <Server className="w-4 h-4 text-blue-400" />
                                <h4 className="text-xs font-bold font-mono text-slate-200">{node.name}</h4>
                              </div>
                              <span className="h-2 w-2 rounded-full bg-green-400" />
                            </div>
                            <p className="text-slate-500 text-[10px] font-mono">IP: {node.ip}</p>
                          </div>

                          {/* Pod grid embedded in Node card */}
                          <div className="my-3 bg-slate-950/60 p-2 rounded-lg border border-slate-800/80 min-h-[50px]">
                            <p className="text-[9px] uppercase font-bold text-slate-500 tracking-wider mb-1.5 font-mono">Scheduled Pods ({allocatedPods.length})</p>
                            <div className="flex flex-wrap gap-1.5">
                              {allocatedPods.map(pod => (
                                <motion.button
                                  key={pod.id}
                                  layoutId={pod.id}
                                  onClick={() => handleSelectPod(pod)}
                                  className={`h-4.5 min-w-[18px] text-[8px] font-mono px-1 rounded flex items-center justify-center font-bold uppercase transition-all duration-150 relative cursor-pointer border ${getPodStatusColor(pod.status)} ${selectedPod?.id === pod.id ? 'ring-2 ring-blue-500 scale-110 z-10' : ''}`}
                                  title={`${pod.name} [${pod.status}]`}
                                >
                                  {pod.deploymentName.substring(0, 2)}
                                  {/* Small indicator inside pod */}
                                  {pod.status === "Crashed" && (
                                    <span className="absolute -top-1 -right-1 h-2 w-2 bg-red-600 rounded-full animate-ping" />
                                  )}
                                </motion.button>
                              ))}
                              {allocatedPods.length === 0 && (
                                <span className="text-[10px] text-slate-600 font-mono italic">No Pods Assigned</span>
                              )}
                            </div>
                          </div>

                          {/* Metrics bar */}
                          <div className="border-t border-slate-900 pt-3 flex flex-col gap-1.5">
                            <div>
                              <div className="flex justify-between text-[9px] text-slate-400 font-mono mb-0.5">
                                <span>CPU</span>
                                <span>{node.cpuUsed} / {node.cpuAllocatable} Cores ({cpuPercent}%)</span>
                              </div>
                              <div className="h-1 bg-slate-900 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full rounded-full transition-all duration-300 ${cpuPercent > 80 ? 'bg-red-500' : cpuPercent > 50 ? 'bg-amber-500' : 'bg-blue-500'}`} 
                                  style={{ width: `${cpuPercent}%` }} 
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[9px] text-slate-400 font-mono mb-0.5">
                                <span>RAM</span>
                                <span>{node.memoryUsed}MB / {node.memoryAllocatable}MB ({memPercent}%)</span>
                              </div>
                              <div className="h-1 bg-slate-900 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full rounded-full transition-all duration-300 ${memPercent > 80 ? 'bg-red-500' : memPercent > 50 ? 'bg-amber-500' : 'bg-indigo-500'}`} 
                                  style={{ width: `${memPercent}%` }} 
                                />
                              </div>
                            </div>
                          </div>

                        </div>
                      );
                    })}

                  </div>

                  <p className="text-slate-500 text-[10px] font-mono mt-4 italic text-center">
                    💡 Hint: Click any active pod container box above to inspect details, view real-time logs, or inject container crash failure.
                  </p>
                </div>

                {/* 3. Deployments Console Container */}
                <div className="bg-[#0D1117] border border-slate-800 rounded-lg p-5 shadow-md">
                  <div className="flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
                    <div className="flex items-center gap-2">
                      <Layers className="w-5 h-5 text-purple-400" />
                      <div>
                        <h3 className="text-sm font-bold text-white">Declarative Deployments Manager</h3>
                        <p className="text-[11px] text-slate-400">Replicaset orchestration and live container scaling controls</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => setShowDeployModal(true)}
                      className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-lg transition-all"
                    >
                      <Plus className="w-4 h-4" /> Create Deployment
                    </button>
                  </div>

                  <div className="flex flex-col gap-3">
                    {cluster.deployments.map(dep => {
                      const activeCount = cluster.pods.filter(p => p.deploymentName === dep.name && p.status === "Running").length;
                      const pendingCount = cluster.pods.filter(p => p.deploymentName === dep.name && p.status === "Pending").length;
                      const terminatingCount = cluster.pods.filter(p => p.deploymentName === dep.name && p.status === "Terminating").length;

                      return (
                        <div 
                          key={dep.id} 
                          className="bg-[#0A0C10] border border-slate-800 p-4 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-slate-700 transition"
                        >
                          <div className="flex items-start gap-3">
                            <div className="bg-purple-500/10 border border-purple-500/20 p-2 rounded mt-1">
                              <Layers className="w-4 h-4 text-purple-400" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm font-semibold text-white font-mono">{dep.name}</h4>
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                                  {dep.image}
                                </span>
                              </div>
                              
                              {/* Replica Status Pills */}
                              <div className="flex flex-wrap items-center gap-2.5 mt-2 font-mono text-[10px]">
                                <span className="text-slate-400">Replicas:</span>
                                <span className="flex items-center gap-1 bg-green-500/10 text-green-400 px-1.5 py-0.5 rounded border border-green-500/20">
                                  <span className="h-1.5 w-1.5 rounded-full bg-green-400" /> {activeCount} Running
                                </span>
                                {pendingCount > 0 && (
                                  <span className="flex items-center gap-1 bg-amber-500/10 text-amber-400 px-1.5 py-0.5 rounded border border-amber-500/20 animate-pulse">
                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> {pendingCount} Pending
                                  </span>
                                )}
                                {terminatingCount > 0 && (
                                  <span className="flex items-center gap-1 bg-gray-500/10 text-gray-400 px-1.5 py-0.5 rounded border border-gray-500/20">
                                    <span className="h-1.5 w-1.5 rounded-full bg-gray-400" /> {terminatingCount} Terminating
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Control Actions buttons */}
                          <div className="flex flex-wrap items-center gap-3 bg-[#0A0C10] p-2 rounded-lg border border-slate-800 self-end md:self-auto">
                            
                            {/* Replica Incrementor/Decrementor */}
                            <div className="flex items-center gap-2 border-r border-slate-800 pr-3 mr-1.5">
                              <span className="text-[10px] uppercase font-bold text-slate-500 font-mono">Scale:</span>
                              <button 
                                onClick={() => handleScale(dep.name, dep.replicas - 1)}
                                className="h-6 w-6 bg-slate-900 border border-slate-800 rounded flex items-center justify-center hover:bg-slate-800 text-slate-300 cursor-pointer"
                                title="Scale Down"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-5 text-center font-bold text-white font-mono">{dep.replicas}</span>
                              <button 
                                onClick={() => handleScale(dep.name, dep.replicas + 1)}
                                className="h-6 w-6 bg-slate-900 border border-slate-800 rounded flex items-center justify-center hover:bg-slate-800 text-slate-300 cursor-pointer"
                                title="Scale Up"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Rolling Update trigger */}
                            <button 
                              onClick={() => handleUpdateImage(dep.name, dep.image)}
                              className="bg-indigo-600/10 border border-indigo-500/20 hover:bg-indigo-600 hover:text-white text-indigo-300 text-xs px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                              title="Update Container image version"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Rolling Update
                            </button>
                          </div>

                        </div>
                      );
                    })}
                  </div>

                </div>

                {/* 4. Services Discovery and Simulated Load Balancer */}
                <div className="bg-[#0D1117] border border-slate-800 rounded-lg p-5 shadow-md">
                  <div className="flex items-center gap-2 mb-4 border-b border-slate-800/80 pb-3">
                    <Network className="w-5 h-5 text-emerald-400" />
                    <div>
                      <h3 className="text-sm font-bold text-white">Services Routing & Load Balancers</h3>
                      <p className="text-[11px] text-slate-400">Kubernetes Service Discovery, internal hostname resolutions, and loadbalancer routing distributions</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {cluster.services.map(svc => (
                      <div key={svc.id} className="bg-[#0A0C10] border border-slate-800 p-4 rounded-lg flex flex-col justify-between hover:border-slate-700 transition">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] uppercase font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                              {svc.name === "frontend-service" ? "LoadBalancer" : "ClusterIP"}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono font-bold">Port: {svc.ports[0].port}</span>
                          </div>
                          <h4 className="text-xs font-bold text-white font-mono mb-1">{svc.name}</h4>
                          
                          <div className="flex flex-col gap-1 text-[11px] font-mono text-slate-400 mt-3 bg-slate-950 p-2.5 rounded border border-slate-800/50">
                            <div>Cluster IP: <span className="text-slate-200">{svc.clusterIP}</span></div>
                            {svc.externalIP !== "None" && (
                              <div>External IP: <span className="text-slate-200">{svc.externalIP}</span></div>
                            )}
                            <div className="truncate" title={svc.internalUrl}>
                              DNS: <span className="text-blue-400 select-all">{svc.internalUrl}</span>
                            </div>
                          </div>

                          <div className="mt-3">
                            <p className="text-[9px] uppercase font-mono font-bold text-slate-500 tracking-wider mb-1.5">Pod Target Endpoints ({svc.endpoints.length})</p>
                            <div className="flex flex-wrap gap-1">
                              {svc.endpoints.map((ep, idx) => (
                                <span key={idx} className="bg-slate-950 border border-slate-800 text-slate-400 text-[9px] px-1.5 py-0.5 rounded font-mono">
                                  {ep}
                                </span>
                              ))}
                              {svc.endpoints.length === 0 && (
                                <span className="text-[9px] text-red-400 font-mono italic">No Pods Matching Selectors!</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 border-t border-slate-900 pt-3 flex items-center justify-between">
                          <div className="font-mono text-[10px] text-slate-500">
                            Requests: <span className="text-slate-300 font-bold">{svc.requestsServed.toLocaleString()}</span>
                          </div>
                          <button
                            onClick={() => handleBurstTraffic(svc.name)}
                            disabled={svc.endpoints.length === 0}
                            className={`px-2.5 py-1 text-[10px] font-bold rounded cursor-pointer flex items-center gap-1 transition-all ${svc.endpoints.length === 0 ? 'bg-slate-800 text-slate-600 border border-slate-800 cursor-not-allowed' : 'bg-emerald-600/10 border border-emerald-500/20 hover:bg-emerald-600 hover:text-white text-emerald-300'}`}
                            title="Inject burst requests to simulate traffic routing"
                          >
                            <Send className="w-3 h-3" /> Burst Traffic
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>

              {/* Right Side: Interactive CLI & Diagnostics Terminal (4 cols) */}
              <div className="xl:col-span-4 flex flex-col gap-6 sticky top-24">
                
                {/* 1. KubeMini Command Console (kubectl shell) */}
                <div className="bg-[#0A0C10] border border-slate-800 rounded-lg overflow-hidden shadow-2xl flex flex-col h-[400px]">
                  
                  {/* Top Header bar */}
                  <div className="bg-[#0D1117] border-b border-slate-800 px-4 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TerminalIcon className="w-4 h-4 text-blue-400" />
                      <span className="text-xs font-bold font-mono text-slate-200">kubectl CLI Console</span>
                    </div>
                    <div className="flex gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                      <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                    </div>
                  </div>

                  {/* Terminal Log Area */}
                  <div className="flex-1 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed text-slate-300 flex flex-col gap-3 bg-black">
                    {terminalHistory.map((item, idx) => (
                      <div key={idx} className="border-b border-slate-900/40 pb-2">
                        <div className="flex items-start gap-1.5 text-blue-400 font-bold select-none">
                          <span>$</span>
                          <span>{item.cmd}</span>
                        </div>
                        <div className="whitespace-pre-wrap text-slate-300 mt-1 pl-3 border-l border-slate-900">
                          {item.out}
                        </div>
                      </div>
                    ))}
                    <div ref={terminalEndRef} />
                  </div>

                  {/* Quick-Action Clickable CLI templates */}
                  <div className="bg-[#0A0C10] border-t border-slate-800 px-3 py-2 flex flex-wrap gap-1.5">
                    <button 
                      onClick={() => setTerminalInput("kubectl get nodes")} 
                      className="bg-slate-900 hover:bg-slate-800 text-[10px] px-2 py-0.5 rounded text-slate-400 font-mono cursor-pointer border border-slate-800"
                    >
                      get nodes
                    </button>
                    <button 
                      onClick={() => setTerminalInput("kubectl get pods")} 
                      className="bg-slate-900 hover:bg-slate-800 text-[10px] px-2 py-0.5 rounded text-slate-400 font-mono cursor-pointer border border-slate-800"
                    >
                      get pods
                    </button>
                    <button 
                      onClick={() => setTerminalInput("kubectl get deploy")} 
                      className="bg-slate-900 hover:bg-slate-800 text-[10px] px-2 py-0.5 rounded text-slate-400 font-mono cursor-pointer border border-slate-800"
                    >
                      get deploy
                    </button>
                    <button 
                      onClick={() => setTerminalInput("kubectl get svc")} 
                      className="bg-slate-900 hover:bg-slate-800 text-[10px] px-2 py-0.5 rounded text-slate-400 font-mono cursor-pointer border border-slate-800"
                    >
                      get svc
                    </button>
                    <button 
                      onClick={() => setTerminalInput("kubectl explain scheduler")} 
                      className="bg-slate-900 hover:bg-slate-800 text-[10px] px-2 py-0.5 rounded text-indigo-300 font-mono cursor-pointer border border-indigo-500/10"
                    >
                      explain scheduler 🤖
                    </button>
                  </div>

                  {/* Input form */}
                  <form onSubmit={handleTerminalSubmit} className="bg-[#0D1117] border-t border-slate-800 p-3 flex gap-2">
                    <span className="text-blue-500 font-mono font-bold select-none py-1.5 pl-1">$</span>
                    <input 
                      type="text" 
                      value={terminalInput}
                      onChange={(e) => setTerminalInput(e.target.value)}
                      placeholder="Type 'kubectl help' or consult the Gemini expert..."
                      className="flex-1 bg-transparent border-none text-white focus:outline-none focus:ring-0 font-mono text-[11px] py-1.5"
                    />
                    <button 
                      type="submit"
                      className="bg-blue-600 hover:bg-blue-500 text-white p-1.5 rounded cursor-pointer flex items-center justify-center transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>

                {/* 2. Container Live Diagnostics Logs Console (Active selection) */}
                <div className="bg-[#0A0C10] border border-slate-800 rounded-lg overflow-hidden shadow-2xl flex flex-col h-[400px]">
                  
                  {/* Title Bar */}
                  <div className="bg-[#0D1117] border-b border-slate-800 px-4 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
                      <span className="text-xs font-bold text-slate-200">Diagnostics Log Reader</span>
                    </div>
                    {selectedPod && (
                      <span className={`text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded border ${selectedPod.status === 'Running' ? 'bg-green-500/10 border-green-500/20 text-green-400' : 'bg-red-500/10 border-red-500/20 text-red-400'}`}>
                        {selectedPod.status}
                      </span>
                    )}
                  </div>

                  {selectedPod ? (
                    <div className="flex-1 flex flex-col bg-black">
                      {/* Pod metadata summary info */}
                      <div className="bg-[#0D1117] p-3 border-b border-slate-800 flex flex-col gap-1 font-mono text-[10px]">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Pod Identity:</span>
                          <span className="text-slate-300 font-bold truncate max-w-[200px]">{selectedPod.name}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Cluster Node:</span>
                          <span className="text-blue-400">{selectedPod.nodeName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Allocated IP:</span>
                          <span className="text-emerald-400">{selectedPod.ip}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Restarts count:</span>
                          <span className={`font-bold ${selectedPod.restarts > 0 ? 'text-amber-400' : 'text-slate-400'}`}>{selectedPod.restarts} times</span>
                        </div>

                        {/* Direct troubleshooting failure injectors */}
                        <div className="grid grid-cols-2 gap-2 mt-2">
                          <button
                            onClick={() => handleCrashPod(selectedPod.id)}
                            className="bg-red-950 hover:bg-red-900 border border-red-500/30 text-red-200 text-[10px] py-1 px-2 rounded flex items-center justify-center gap-1.5 cursor-pointer font-bold transition"
                            title="Simulate Container SIGSEGV / out-of-memory crash"
                          >
                            <Flame className="w-3 h-3 text-red-400 animate-pulse" /> Crash Container
                          </button>
                          <button
                            onClick={() => handleDeletePod(selectedPod.id)}
                            className="bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-[10px] py-1 px-2 rounded flex items-center justify-center gap-1.5 cursor-pointer font-bold transition"
                            title="Force delete container (Scheduler will spin up replacement)"
                          >
                            <Square className="w-3 h-3 text-slate-400" /> Force Delete
                          </button>
                        </div>
                      </div>

                      {/* Log Console Output text */}
                      <div className="flex-1 bg-black p-4 font-mono text-[10px] leading-relaxed text-slate-300 overflow-y-auto whitespace-pre-wrap select-all">
                        {loadingLogs ? (
                          <div className="h-full flex flex-col items-center justify-center gap-2">
                            <RefreshCw className="w-5 h-5 text-emerald-400 animate-spin" />
                            <span className="text-slate-500 italic">Streaming Kubelet logging buffer...</span>
                          </div>
                        ) : (
                          selectedPodLogs
                        )}
                      </div>
                      
                      <div className="bg-[#0D1117] px-3 py-2.5 border-t border-slate-800 flex justify-between items-center">
                        <span className="text-[9px] uppercase text-slate-500 font-mono font-bold">
                          Stream: 115200 Baud
                        </span>
                        <button
                          onClick={() => fetchLogs(selectedPod.id)}
                          className="bg-[#0A0C10] hover:bg-slate-800 border border-slate-800 text-[10px] px-2.5 py-1 rounded text-slate-300 font-mono cursor-pointer flex items-center gap-1 transition"
                        >
                          <RefreshCw className="w-3 h-3 animate-spin" /> Reload Logs
                        </button>
                      </div>

                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-black">
                      <HelpCircle className="w-12 h-12 text-slate-700 mb-2 animate-pulse" />
                      <h4 className="text-xs font-bold text-slate-400 mb-1">No Container Selected</h4>
                      <p className="text-slate-600 text-[11px] max-w-[200px]">Click any active pod in the topology map above to load real-time logs and inspect container statuses.</p>
                    </div>
                  )}

                </div>

              </div>

            </div>
          )}

          {/* YAML DECLARATIVE EDITOR TAB VIEW */}
          {activeTab === "yaml" && (
            <div className="bg-[#0D1117] border border-slate-800 rounded-lg p-5 shadow-md flex flex-col md:flex-row gap-6">
              
              {/* YAML Editor input */}
              <div className="flex-1 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <FileCode className="w-5 h-5 text-indigo-400" />
                    <div>
                      <h3 className="text-sm font-bold text-white">Declarative YAML deployment.yaml Specification</h3>
                      <p className="text-[11px] text-slate-400">Describe the desired state of your applications declaratively</p>
                    </div>
                  </div>
                  <button
                    onClick={handleApplyYaml}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-lg transition-all"
                  >
                    <Play className="w-4 h-4 fill-current" /> Apply Declarative Config
                  </button>
                </div>

                <div className="relative">
                  <textarea
                    value={yamlContent}
                    onChange={(e) => setYamlContent(e.target.value)}
                    className="w-full h-[500px] bg-black text-indigo-200 border border-slate-800 rounded p-5 font-mono text-xs leading-relaxed focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-inner resize-none"
                    spellCheck="false"
                    id="yaml-editor-textarea"
                  />
                  <div className="absolute bottom-4 right-4 bg-slate-950 border border-slate-800 text-[10px] px-2.5 py-1 rounded font-mono text-slate-400">
                    Syntax: YAML Spec
                  </div>
                </div>
              </div>

              {/* Sidebar Guide/Presets */}
              <div className="w-full md:w-[350px] bg-[#0A0C10] border border-slate-800 rounded p-5 flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wider mb-4 flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-slate-400" /> Manifest Presets
                  </h4>
                  
                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => setYamlContent(`apiVersion: apps/v1
kind: Deployment
metadata:
  name: order-processor
  namespace: default
spec:
  replicas: 3
  selector:
    matchLabels:
      app: order-processor
  template:
    metadata:
      labels:
        app: order-processor
    spec:
      containers:
      - name: processor
        image: python:3.9-slim
        ports:
        - containerPort: 5000
`)}
                      className="text-left bg-slate-950 border border-slate-800 hover:border-slate-700 p-3 rounded transition text-xs font-mono font-semibold text-slate-300 hover:text-white"
                      id="preset-order-processor"
                    >
                      Python Order Processor Deployment
                      <div className="text-[10px] text-slate-500 font-normal mt-1">Replicas: 3, Image: python:3.9-slim</div>
                    </button>

                    <button
                      onClick={() => setYamlContent(`apiVersion: apps/v1
kind: Deployment
metadata:
  name: billing-api
  namespace: default
spec:
  replicas: 2
  selector:
    matchLabels:
      app: billing-api
  template:
    metadata:
      labels:
        app: billing-api
    spec:
      containers:
      - name: api
        image: golang:alpine
        ports:
        - containerPort: 8080
`)}
                      className="text-left bg-slate-950 border border-slate-800 hover:border-slate-700 p-3 rounded transition text-xs font-mono font-semibold text-slate-300 hover:text-white"
                      id="preset-billing-api"
                    >
                      Golang Billing API Deployment
                      <div className="text-[10px] text-slate-500 font-normal mt-1">Replicas: 2, Image: golang:alpine</div>
                    </button>

                    <button
                      onClick={() => setYamlContent(`apiVersion: apps/v1
kind: Deployment
metadata:
  name: mail-worker
  namespace: default
spec:
  replicas: 1
  selector:
    matchLabels:
      app: mail-worker
  template:
    metadata:
      labels:
        app: mail-worker
    spec:
      containers:
      - name: worker
        image: node:alpine
        ports:
        - containerPort: 3000
`)}
                      className="text-left bg-slate-950 border border-slate-800 hover:border-slate-700 p-3 rounded transition text-xs font-mono font-semibold text-slate-300 hover:text-white"
                      id="preset-mail-worker"
                    >
                      Node Mail Worker Deployment
                      <div className="text-[10px] text-slate-500 font-normal mt-1">Replicas: 1, Image: node:alpine</div>
                    </button>
                  </div>
                </div>

                <div className="mt-6 border-t border-slate-900 pt-4 text-xs text-slate-500 leading-relaxed font-sans">
                  <p className="mb-2">⚠️ <strong className="text-slate-400">Rules Engine:</strong></p>
                  <p>When you click "Apply Declarative Config", the controller parses the YAML metadata and replica configuration in real-time, matching or creating deployment structures, and starts the container allocation loop.</p>
                </div>
              </div>

            </div>
          )}

          {/* DEVOPS ARCHITECTURE GUIDE TAB VIEW */}
          {activeTab === "docs" && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              
              {/* Left Sub-Nav Tabs for Documentation */}
              <div className="md:col-span-3 bg-[#0D1117] border border-slate-800 rounded-lg p-4 flex flex-col gap-2">
                <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-2 px-3 font-mono">Documentation Sections</p>
                
                <button
                  onClick={() => setDocSubTab("architecture")}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded text-xs font-semibold text-left transition-all ${docSubTab === "architecture" ? "bg-blue-600/10 border border-blue-500/30 text-blue-300" : "text-slate-400 hover:text-white hover:bg-[#0A0C10]"}`}
                >
                  <Network className="w-4 h-4" /> System Architecture
                </button>
                <button
                  onClick={() => setDocSubTab("structure")}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded text-xs font-semibold text-left transition-all ${docSubTab === "structure" ? "bg-blue-600/10 border border-blue-500/30 text-blue-300" : "text-slate-400 hover:text-white hover:bg-[#0A0C10]"}`}
                >
                  <FileText className="w-4 h-4" /> Folders Directory
                </button>
                <button
                  onClick={() => setDocSubTab("code")}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded text-xs font-semibold text-left transition-all ${docSubTab === "code" ? "bg-blue-600/10 border border-blue-500/30 text-blue-300" : "text-slate-400 hover:text-white hover:bg-[#0A0C10]"}`}
                >
                  <Code className="w-4 h-4" /> Core Module Codebase
                </button>
                <button
                  onClick={() => setDocSubTab("deploy")}
                  className={`flex items-center gap-2.5 px-4 py-2.5 rounded text-xs font-semibold text-left transition-all ${docSubTab === "deploy" ? "bg-blue-600/10 border border-blue-500/30 text-blue-300" : "text-slate-400 hover:text-white hover:bg-[#0A0C10]"}`}
                >
                  <Server className="w-4 h-4" /> Docker & CD Pipelines
                </button>

                <div className="mt-6 border-t border-slate-800 pt-4 p-3 bg-[#0A0C10] rounded border border-slate-800">
                  <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider mb-2">Systems Engineering</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-sans">
                    These designs model a commercial distributed orchestration framework, leveraging declarative states, role based guardrails, and automated scheduling.
                  </p>
                </div>
              </div>

              {/* Right panel - Dynamic Doc Render */}
              <div className="md:col-span-9 bg-[#0D1117] border border-slate-800 rounded-lg p-5 min-h-[500px] shadow-md flex flex-col justify-between">
                
                {docSubTab === "architecture" && (
                  <div className="flex flex-col gap-5">
                    <div>
                      <h3 className="text-base font-bold text-white mb-1">Distributed Cluster System Design</h3>
                      <p className="text-xs text-slate-400">{systemArchitecture.summary}</p>
                    </div>

                    <div className="bg-black border border-slate-800 p-4 rounded overflow-x-auto">
                      <pre className="font-mono text-[10px] leading-relaxed text-indigo-300 select-all">{systemArchitecture.asciiDiagram}</pre>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {systemArchitecture.components.map((comp, idx) => (
                        <div key={idx} className="bg-[#0A0C10] border border-slate-800 p-4 rounded-lg">
                          <h4 className="text-xs font-bold text-white font-mono mb-1.5 flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" /> {comp.name}
                          </h4>
                          <p className="text-xs text-slate-400 leading-relaxed font-sans">{comp.role}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {docSubTab === "structure" && (
                  <div className="flex flex-col gap-4">
                    <div>
                      <h3 className="text-base font-bold text-white mb-1">Production Nest.js Folder Structure</h3>
                      <p className="text-xs text-slate-400">Standard architectural directory structure separating central plane controllers from remote node agents.</p>
                    </div>

                    <div className="bg-black border border-slate-800 p-5 rounded overflow-x-auto">
                      <pre className="font-mono text-xs leading-relaxed text-slate-300 select-all">{folderStructure}</pre>
                    </div>
                  </div>
                )}

                {docSubTab === "code" && (
                  <div className="flex flex-col gap-5">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                      <div>
                        <h3 className="text-base font-bold text-white mb-1">Core Modules Implementation</h3>
                        <p className="text-xs text-slate-400">Complete, production-ready NestJS Typescript codebases.</p>
                      </div>

                      {/* Code switcher */}
                      <div className="flex flex-wrap bg-slate-950 p-1 rounded border border-slate-800">
                        {codeModules.map((mod, idx) => (
                          <button
                            key={idx}
                            onClick={() => setSelectedCodeModule(idx)}
                            className={`px-3 py-1.5 rounded text-[10px] font-mono font-bold transition ${selectedCodeModule === idx ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
                          >
                            {mod.filename.split('/').pop()}
                          </button>
                        ))}
                      </div>
                    </div>

                    <p className="text-xs text-indigo-300 bg-indigo-500/5 border border-indigo-500/10 px-4 py-2.5 rounded font-mono leading-relaxed">
                      💡 {codeModules[selectedCodeModule].description}
                    </p>

                    <div className="bg-black border border-slate-800 p-5 rounded overflow-x-auto relative">
                      <button 
                        onClick={() => {
                          navigator.clipboard.writeText(codeModules[selectedCodeModule].code);
                          triggerAlert(`Copied ${codeModules[selectedCodeModule].filename} code to clipboard!`);
                        }}
                        className="absolute top-4 right-4 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-[10px] font-mono text-slate-400 hover:text-white px-3 py-1.5 rounded cursor-pointer transition"
                      >
                        Copy Code
                      </button>
                      <pre className="font-mono text-[10px] leading-relaxed text-slate-300 select-all">{codeModules[selectedCodeModule].code}</pre>
                    </div>
                  </div>
                )}

                {docSubTab === "deploy" && (
                  <div className="flex flex-col gap-6">
                    <div>
                      <h3 className="text-base font-bold text-white mb-1">Docker Compose Development & CD Pipelines</h3>
                      <p className="text-xs text-slate-400">Production configs for local containerized development and automated GitHub Actions pipelines.</p>
                    </div>

                    <div className="grid grid-cols-1 gap-6">
                      
                      <div>
                        <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-400" /> docker-compose.yaml
                        </h4>
                        <div className="bg-black border border-slate-800 p-4 rounded overflow-x-auto relative">
                          <button 
                            onClick={() => {
                              navigator.clipboard.writeText(deploymentGuide.dockerCompose);
                              triggerAlert("Copied docker-compose.yaml config to clipboard!");
                            }}
                            className="absolute top-4 right-4 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-[10px] font-mono text-slate-400 hover:text-white px-3 py-1.5 rounded cursor-pointer transition"
                          >
                            Copy YAML
                          </button>
                          <pre className="font-mono text-[10px] leading-relaxed text-slate-300 select-all">{deploymentGuide.dockerCompose}</pre>
                        </div>
                      </div>

                      <div>
                        <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-purple-400" /> GitHub Actions CI/CD Pipeline (.yml)
                        </h4>
                        <div className="bg-black border border-slate-800 p-4 rounded overflow-x-auto relative">
                          <button 
                            onClick={() => {
                              navigator.clipboard.writeText(deploymentGuide.githubActions);
                              triggerAlert("Copied github actions pipeline config to clipboard!");
                            }}
                            className="absolute top-4 right-4 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-[10px] font-mono text-slate-400 hover:text-white px-3 py-1.5 rounded cursor-pointer transition"
                          >
                            Copy YAML
                          </button>
                          <pre className="font-mono text-[10px] leading-relaxed text-slate-300 select-all">{deploymentGuide.githubActions}</pre>
                        </div>
                      </div>

                    </div>
                  </div>
                )}

                {/* Milestones Stepper Footer */}
                <div className="mt-8 border-t border-slate-800 pt-6">
                  <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wider mb-4">Step-by-Step Project Implementation Milestones</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    {milestones.map((milestone, idx) => (
                      <div key={idx} className="bg-[#0A0C10] border border-slate-800 p-4 rounded-lg flex flex-col justify-between">
                        <div>
                          <span className="text-[9px] font-mono font-bold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                            Milestone {idx + 1}
                          </span>
                          <h5 className="text-xs font-bold text-slate-200 mt-2 font-sans">{milestone.title.split(': ')[1]}</h5>
                          <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed font-sans">{milestone.description}</p>
                        </div>
                        <ul className="mt-3 text-[10px] text-slate-400 space-y-1 font-sans pl-1.5 list-disc border-t border-slate-800/60 pt-3">
                          {milestone.tasks.map((t, tid) => (
                            <li key={tid}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>

              </div>

            </div>
          )}

        </main>
      )}

      {/* FOOTER */}
      <footer className="border-t border-slate-800 bg-[#070a12]/80 px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 mt-12">
        <p className="text-xs text-slate-500 font-mono">
          &copy; 2026 KubeMini Cluster Simulator &bull; Developed by Senior Systems Architects
        </p>
        <div className="flex gap-4 font-mono text-xs text-slate-400">
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 bg-green-500 rounded-full animate-ping" />
            Control Loop Reconcile: ACTIVE
          </span>
          <span className="text-slate-600">|</span>
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> UTC Time: 06:25:00
          </span>
        </div>
      </footer>

      {/* MODAL: CREATE DEPLOYMENT */}
      <AnimatePresence>
        {showDeployModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0D1117] border border-slate-800 w-full max-w-md rounded-lg p-6 shadow-2xl overflow-hidden"
              id="create-deployment-modal"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                <h3 className="text-sm font-bold text-white">Create New App Deployment</h3>
                <button 
                  onClick={() => setShowDeployModal(false)}
                  className="text-slate-400 hover:text-white font-bold text-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleDeploy} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-400 font-mono uppercase mb-1">Deployment Name</label>
                  <input
                    type="text"
                    required
                    value={newDeployForm.name}
                    onChange={(e) => setNewDeployForm({...newDeployForm, name: e.target.value})}
                    placeholder="e.g. auth-service"
                    className="w-full bg-black border border-slate-800 text-white rounded py-2 px-3 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-xs"
                    id="new-deployment-name-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 font-mono uppercase mb-1">Docker Image</label>
                  <input
                    type="text"
                    required
                    value={newDeployForm.image}
                    onChange={(e) => setNewDeployForm({...newDeployForm, image: e.target.value})}
                    placeholder="e.g. nginx:alpine, redis:alpine"
                    className="w-full bg-black border border-slate-800 text-white rounded py-2 px-3 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-xs"
                    id="new-deployment-image-input"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-400 font-mono uppercase mb-1">Replicas</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={10}
                      value={newDeployForm.replicas}
                      onChange={(e) => setNewDeployForm({...newDeployForm, replicas: parseInt(e.target.value) || 1})}
                      className="w-full bg-black border border-slate-800 text-white rounded py-2 px-3 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-xs"
                      id="new-deployment-replicas-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 font-mono uppercase mb-1">Container Port</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={65535}
                      value={newDeployForm.port}
                      onChange={(e) => setNewDeployForm({...newDeployForm, port: parseInt(e.target.value) || 80})}
                      className="w-full bg-black border border-slate-800 text-white rounded py-2 px-3 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-xs"
                      id="new-deployment-port-input"
                    />
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-800 pt-4 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowDeployModal(false)}
                    className="border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white py-2 px-4 rounded text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="bg-blue-600 hover:bg-blue-500 text-white py-2 px-5 rounded text-xs font-semibold cursor-pointer shadow-lg transition"
                    id="submit-new-deployment-btn"
                  >
                    Deploy to Worker Nodes
                  </button>
                </div>
              </form>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}

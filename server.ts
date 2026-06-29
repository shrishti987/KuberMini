import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { 
  ClusterState, ClusterNode, Pod, Deployment, ClusterService, ClusterStats, UserRole, UserSession 
} from "./src/types.js"; // Note: using .js extension for TS compiling or importing directly in tsx

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

// Initialize Gemini SDK with safety checks
const geminiApiKey = process.env.GEMINI_API_KEY;
const isGeminiEnabled = geminiApiKey && geminiApiKey !== "MY_GEMINI_API_KEY" && geminiApiKey.trim() !== "";
const ai = isGeminiEnabled 
  ? new GoogleGenAI({ 
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    }) 
  : null;

// ==========================================
// 1. In-Memory Simulated Cluster Database
// ==========================================

let session: UserSession = {
  username: "admin-user",
  role: UserRole.ADMIN
};

let nodes: ClusterNode[] = [
  {
    id: "node-control-plane",
    name: "kube-control-plane",
    status: "Ready",
    role: "control-plane",
    cpuAllocatable: 2.0,
    cpuUsed: 0.2,
    memoryAllocatable: 2048,
    memoryUsed: 250,
    ip: "192.168.1.10",
    podsCount: 1
  },
  {
    id: "node-worker-1",
    name: "kube-worker-1",
    status: "Ready",
    role: "worker",
    cpuAllocatable: 4.0,
    cpuUsed: 0.0,
    memoryAllocatable: 4096,
    memoryUsed: 0,
    ip: "192.168.1.11",
    podsCount: 0
  },
  {
    id: "node-worker-2",
    name: "kube-worker-2",
    status: "Ready",
    role: "worker",
    cpuAllocatable: 4.0,
    cpuUsed: 0.0,
    memoryAllocatable: 4096,
    memoryUsed: 0,
    ip: "192.168.1.12",
    podsCount: 0
  },
  {
    id: "node-worker-3",
    name: "kube-worker-3",
    status: "Ready",
    role: "worker",
    cpuAllocatable: 4.0,
    cpuUsed: 0.0,
    memoryAllocatable: 4096,
    memoryUsed: 0,
    ip: "192.168.1.13",
    podsCount: 0
  }
];

let deployments: Deployment[] = [
  {
    id: "dep-frontend",
    name: "frontend-service",
    namespace: "default",
    replicas: 2,
    availableReplicas: 2,
    selector: { app: "frontend" },
    image: "nginx:alpine",
    labels: { app: "frontend", tier: "web" },
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(), // 1 day ago
    updateStrategy: "RollingUpdate",
    cpuLimit: 200,
    memoryLimit: 256,
    healthCheck: {
      path: "/",
      port: 80,
      initialDelaySeconds: 3,
      periodSeconds: 10
    }
  },
  {
    id: "dep-api",
    name: "api-backend",
    namespace: "default",
    replicas: 2,
    availableReplicas: 2,
    selector: { app: "backend" },
    image: "node:18-slim",
    labels: { app: "backend", tier: "api" },
    createdAt: new Date(Date.now() - 3600000 * 12).toISOString(), // 12 hours ago
    updateStrategy: "RollingUpdate",
    cpuLimit: 400,
    memoryLimit: 512,
    healthCheck: {
      path: "/healthz",
      port: 3000,
      initialDelaySeconds: 5,
      periodSeconds: 10
    }
  },
  {
    id: "dep-cache",
    name: "database-cache",
    namespace: "default",
    replicas: 1,
    availableReplicas: 1,
    selector: { app: "cache" },
    image: "redis:7.0-alpine",
    labels: { app: "cache", tier: "db" },
    createdAt: new Date(Date.now() - 3600000 * 48).toISOString(), // 2 days ago
    updateStrategy: "Recreate",
    cpuLimit: 500,
    memoryLimit: 256,
    healthCheck: {
      path: "",
      port: 6379,
      initialDelaySeconds: 2,
      periodSeconds: 15
    }
  }
];

let pods: Pod[] = [];
let services: ClusterService[] = [
  {
    id: "svc-frontend",
    name: "frontend-service",
    namespace: "default",
    clusterIP: "10.96.10.15",
    externalIP: "34.120.45.89",
    ports: [{ port: 80, targetPort: 80, protocol: "TCP" }],
    selector: { app: "frontend" },
    endpoints: [],
    internalUrl: "frontend-service.default.svc.cluster.local",
    requestsServed: 14502
  },
  {
    id: "svc-api",
    name: "api-backend",
    namespace: "default",
    clusterIP: "10.96.55.221",
    externalIP: "None",
    ports: [{ port: 8080, targetPort: 3000, protocol: "TCP" }],
    selector: { app: "backend" },
    endpoints: [],
    internalUrl: "api-backend.default.svc.cluster.local",
    requestsServed: 98401
  },
  {
    id: "svc-cache",
    name: "database-cache",
    namespace: "default",
    clusterIP: "10.96.99.7",
    externalIP: "None",
    ports: [{ port: 6379, targetPort: 6379, protocol: "TCP" }],
    selector: { app: "cache" },
    endpoints: [],
    internalUrl: "database-cache.default.svc.cluster.local",
    requestsServed: 4122
  }
];

let simulatedTrafficQps = 15.5;

// ==========================================
// 2. Scheduler and State Controller Loops
// ==========================================

// Simple Kube-Scheduler function: schedules pods based on worker resource utilization
function schedulePod(podName: string, cpuRequiredMilli: number, memRequiredMb: number): string {
  // Filter only worker nodes and those that are Ready
  const workerNodes = nodes.filter(n => n.role === "worker" && n.status === "Ready");
  if (workerNodes.length === 0) {
    return "kube-control-plane"; // Fallback to control plane if no workers are ready
  }

  // Find worker node with the most remaining allocatable CPU
  let bestNode = workerNodes[0];
  let maxAvailableCpu = bestNode.cpuAllocatable - (bestNode.cpuUsed);

  for (let i = 1; i < workerNodes.length; i++) {
    const node = workerNodes[i];
    const availableCpu = node.cpuAllocatable - (node.cpuUsed);
    if (availableCpu > maxAvailableCpu) {
      maxAvailableCpu = availableCpu;
      bestNode = node;
    }
  }

  return bestNode.name;
}

// Generate IP addresses
function generatePodIp(): string {
  return `10.244.${Math.floor(Math.random() * 254) + 1}.${Math.floor(Math.random() * 254) + 1}`;
}

// Create initial Pods for deployments
function syncDeploymentsToPods() {
  deployments.forEach(dep => {
    // Count existing active pods for this deployment
    const activePods = pods.filter(p => p.deploymentName === dep.name && p.status !== "Terminating");
    const diff = dep.replicas - activePods.length;

    if (diff > 0) {
      // Scale UP: Spawn missing pods
      for (let i = 0; i < diff; i++) {
        const podId = `pod-${dep.name}-${Math.random().toString(36).substring(2, 7)}`;
        const scheduledNode = schedulePod(podId, dep.cpuLimit, dep.memoryLimit);
        
        const newPod: Pod = {
          id: podId,
          name: `${dep.name}-${Math.random().toString(36).substring(2, 7)}`,
          deploymentName: dep.name,
          namespace: dep.namespace,
          nodeName: scheduledNode,
          image: dep.image,
          status: "Pending",
          restarts: 0,
          cpuUsage: 0,
          memoryUsage: 0,
          ip: generatePodIp(),
          createdAt: new Date().toISOString(),
          ports: [dep.healthCheck.port],
          healthCheckPassed: false,
          conditions: [
            { type: "PodScheduled", status: "True", lastTransitionTime: new Date().toISOString() },
            { type: "Initialized", status: "False", lastTransitionTime: new Date().toISOString() },
            { type: "ContainersReady", status: "False", lastTransitionTime: new Date().toISOString() },
            { type: "Ready", status: "False", lastTransitionTime: new Date().toISOString() }
          ]
        };

        pods.push(newPod);

        // Simulate startup delay
        setTimeout(() => {
          const p = pods.find(x => x.id === podId);
          if (p) {
            p.status = "Running";
            p.cpuUsage = Math.floor(dep.cpuLimit * 0.4);
            p.memoryUsage = Math.floor(dep.memoryLimit * 0.6);
            p.healthCheckPassed = true;
            p.conditions.forEach(cond => {
              cond.status = "True";
              cond.lastTransitionTime = new Date().toISOString();
            });
          }
        }, 3000);
      }
    } else if (diff < 0) {
      // Scale DOWN: Kill extra pods
      const podsToKill = activePods.slice(0, Math.abs(diff));
      podsToKill.forEach(p => {
        p.status = "Terminating";
        p.conditions.find(c => c.type === "Ready")!.status = "False";
        setTimeout(() => {
          pods = pods.filter(x => x.id !== p.id);
        }, 2000);
      });
    }
  });

  // Re-sync services endpoints
  services.forEach(svc => {
    const matchingPods = pods.filter(p => {
      // Match selector labels
      const dep = deployments.find(d => d.name === p.deploymentName);
      if (!dep) return false;
      
      return Object.keys(svc.selector).every(key => dep.labels[key] === svc.selector[key]);
    });
    
    svc.endpoints = matchingPods.map(p => `${p.ip}:${svc.ports[0].targetPort}`);
  });
}

// Run initial sync
syncDeploymentsToPods();

// Core Cluster Controller Loop (runs every 1.5 seconds)
setInterval(() => {
  // 1. Dynamic pod resource fluctuations
  pods.forEach(p => {
    if (p.status === "Running") {
      const dep = deployments.find(d => d.name === p.deploymentName);
      const limitCpu = dep ? dep.cpuLimit : 200;
      const limitMem = dep ? dep.memoryLimit : 256;

      // Add a bit of natural noise
      const noiseCpu = (Math.random() - 0.5) * 15;
      const noiseMem = (Math.random() - 0.5) * 5;

      p.cpuUsage = Math.max(10, Math.min(limitCpu, Math.floor(p.cpuUsage + noiseCpu)));
      p.memoryUsage = Math.max(20, Math.min(limitMem, Math.floor(p.memoryUsage + noiseMem)));
    } else {
      p.cpuUsage = 0;
      p.memoryUsage = 0;
    }
  });

  // 2. Restart Crashed pods automatically (Auto-Restart / Self-healing System!)
  pods.forEach(p => {
    if (p.status === "Crashed") {
      p.status = "Pending";
      p.restarts += 1;
      p.conditions.find(c => c.type === "Ready")!.status = "False";
      p.conditions.find(c => c.type === "ContainersReady")!.status = "False";

      setTimeout(() => {
        const podRef = pods.find(x => x.id === p.id);
        if (podRef && podRef.status === "Pending") {
          podRef.status = "Running";
          const dep = deployments.find(d => d.name === podRef.deploymentName);
          podRef.cpuUsage = dep ? Math.floor(dep.cpuLimit * 0.4) : 50;
          podRef.memoryUsage = dep ? Math.floor(dep.memoryLimit * 0.6) : 100;
          podRef.healthCheckPassed = true;
          podRef.conditions.forEach(c => {
            c.status = "True";
            c.lastTransitionTime = new Date().toISOString();
          });
        }
      }, 3500);
    }
  });

  // 3. Rollups Nodes Resource metrics based on current pods
  nodes.forEach(n => {
    const assignedPods = pods.filter(p => p.nodeName === n.name);
    n.podsCount = assignedPods.length;

    if (n.role === "control-plane") {
      n.cpuUsed = 0.25 + (Math.random() - 0.5) * 0.05;
      n.memoryUsed = 240 + Math.floor(Math.random() * 10);
    } else {
      // sum up cores
      const sumCpuMilli = assignedPods.reduce((sum, p) => sum + p.cpuUsage, 0);
      const sumMemMb = assignedPods.reduce((sum, p) => sum + p.memoryUsage, 0);

      n.cpuUsed = Number((sumCpuMilli / 1000).toFixed(2));
      n.memoryUsed = sumMemMb;
    }
  });

  // 4. Update deployment available count
  deployments.forEach(dep => {
    const activeRunning = pods.filter(p => p.deploymentName === dep.name && p.status === "Running" && p.healthCheckPassed);
    dep.availableReplicas = activeRunning.length;
  });

  // 5. Simulate global traffic increments
  simulatedTrafficQps = Number((12 + Math.random() * 8).toFixed(1));
  services.forEach(svc => {
    const hitRate = Math.floor(simulatedTrafficQps * (svc.endpoints.length > 0 ? 1 : 0) * (svc.name === "api-backend" ? 2 : 1) * 3);
    svc.requestsServed += hitRate;
  });

}, 1500);

// ==========================================
// 3. RBAC & Auth Middleware
// ==========================================

function checkRole(allowedRoles: UserRole[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (allowedRoles.includes(session.role)) {
      next();
    } else {
      res.status(403).json({ 
        error: "Forbidden", 
        message: `RBAC Policy Denied: Your current role '${session.role}' is not authorized. Required: ${allowedRoles.join(" or ")}` 
      });
    }
  };
}

// ==========================================
// 4. REST API Server Endpoints
// ==========================================

// Auth and Role Switching
app.post("/api/auth/login", (req, res) => {
  const { username, role } = req.body;
  if (role && Object.values(UserRole).includes(role as UserRole)) {
    session = {
      username: username || "operator-user",
      role: role as UserRole
    };
    res.json({ message: "Role changed successfully", session });
  } else {
    res.status(400).json({ error: "Invalid role specified" });
  }
});

app.get("/api/auth/session", (req, res) => {
  res.json(session);
});

// Full cluster state retrieval
app.get("/api/cluster/state", (req, res) => {
  const stats: ClusterStats = {
    totalCpu: nodes.reduce((sum, n) => sum + n.cpuAllocatable, 0),
    usedCpu: Number(nodes.reduce((sum, n) => sum + n.cpuUsed, 0).toFixed(2)),
    totalMemory: nodes.reduce((sum, n) => sum + n.memoryAllocatable, 0),
    usedMemory: nodes.reduce((sum, n) => sum + n.memoryUsed, 0),
    requestRate: simulatedTrafficQps
  };

  res.json({
    nodes,
    deployments,
    pods,
    services,
    stats,
    session
  });
});

// Create Deployment
app.post("/api/cluster/deploy", checkRole([UserRole.ADMIN, UserRole.OPERATOR]), (req, res) => {
  const { name, image, replicas, port } = req.body;

  if (!name || !image) {
    return res.status(400).json({ error: "Deployment Name and Image are required" });
  }

  // Check duplicate
  if (deployments.some(d => d.name === name)) {
    return res.status(409).json({ error: "Deployment already exists" });
  }

  const targetPort = port ? parseInt(port) : 80;

  const newDep: Deployment = {
    id: `dep-${Math.random().toString(36).substring(2, 7)}`,
    name,
    namespace: "default",
    replicas: replicas ? parseInt(replicas) : 1,
    availableReplicas: 0,
    selector: { app: name },
    image,
    labels: { app: name, createdBy: "kubemini" },
    createdAt: new Date().toISOString(),
    updateStrategy: "RollingUpdate",
    cpuLimit: 250,
    memoryLimit: 256,
    healthCheck: {
      path: "/",
      port: targetPort,
      initialDelaySeconds: 3,
      periodSeconds: 10
    }
  };

  deployments.push(newDep);

  // Generate Service Discovery for this Deployment automatically
  const newSvc: ClusterService = {
    id: `svc-${Math.random().toString(36).substring(2, 7)}`,
    name,
    namespace: "default",
    clusterIP: `10.96.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 254) + 1}`,
    externalIP: "None",
    ports: [{ port: targetPort, targetPort: targetPort, protocol: "TCP" }],
    selector: { app: name },
    endpoints: [],
    internalUrl: `${name}.default.svc.cluster.local`,
    requestsServed: 0
  };

  services.push(newSvc);

  syncDeploymentsToPods();

  res.json({ message: "Deployment and Service created successfully", deployment: newDep, service: newSvc });
});

// Scale Deployment
app.post("/api/cluster/scale", checkRole([UserRole.ADMIN, UserRole.OPERATOR]), (req, res) => {
  const { name, replicas } = req.body;
  const dep = deployments.find(d => d.name === name);
  if (!dep) {
    return res.status(404).json({ error: "Deployment not found" });
  }

  dep.replicas = Math.max(0, Math.min(10, parseInt(replicas)));
  syncDeploymentsToPods();
  res.json({ message: `Deployment '${name}' replicas scaled to ${dep.replicas}`, deployment: dep });
});

// Update Deployment (Rolling Update Trigger)
app.post("/api/cluster/update-image", checkRole([UserRole.ADMIN, UserRole.OPERATOR]), (req, res) => {
  const { name, image } = req.body;
  const dep = deployments.find(d => d.name === name);
  if (!dep) {
    return res.status(404).json({ error: "Deployment not found" });
  }

  const oldImage = dep.image;
  dep.image = image;

  // Trigger simulated rolling update sequence:
  // Find pods matching old image, schedule a rolling step-by-step update
  const matchingPods = pods.filter(p => p.deploymentName === name && p.image === oldImage);
  
  if (matchingPods.length > 0) {
    // Flag rolling update underway by changing pod state incrementally
    let step = 0;
    const intervalId = setInterval(() => {
      // Find an active old pod
      const oldPod = pods.find(p => p.deploymentName === name && p.image === oldImage && p.status !== "Terminating");
      if (!oldPod) {
        clearInterval(intervalId);
        return;
      }

      // 1. Spawn a new pod with the new image
      const newPodId = `pod-${name}-${Math.random().toString(36).substring(2, 7)}`;
      const scheduledNode = schedulePod(newPodId, dep.cpuLimit, dep.memoryLimit);
      
      const newPod: Pod = {
        id: newPodId,
        name: `${name}-${Math.random().toString(36).substring(2, 7)}`,
        deploymentName: name,
        namespace: "default",
        nodeName: scheduledNode,
        image: image,
        status: "Pending",
        restarts: 0,
        cpuUsage: 0,
        memoryUsage: 0,
        ip: generatePodIp(),
        createdAt: new Date().toISOString(),
        ports: [dep.healthCheck.port],
        healthCheckPassed: false,
        conditions: [
          { type: "PodScheduled", status: "True", lastTransitionTime: new Date().toISOString() },
          { type: "Initialized", status: "True", lastTransitionTime: new Date().toISOString() },
          { type: "ContainersReady", status: "False", lastTransitionTime: new Date().toISOString() },
          { type: "Ready", status: "False", lastTransitionTime: new Date().toISOString() }
        ]
      };
      pods.push(newPod);

      // Transition the new pod to running
      setTimeout(() => {
        newPod.status = "Running";
        newPod.healthCheckPassed = true;
        newPod.conditions.find(c => c.type === "Ready")!.status = "True";
        newPod.conditions.find(c => c.type === "ContainersReady")!.status = "True";

        // Once new pod is running, set old pod to Terminating
        oldPod.status = "Terminating";
        oldPod.conditions.find(c => c.type === "Ready")!.status = "False";

        // Kill the old pod after termination grace period
        setTimeout(() => {
          pods = pods.filter(p => p.id !== oldPod.id);
          syncDeploymentsToPods();
        }, 1500);

      }, 2500);

      step++;
      if (step >= matchingPods.length) {
        clearInterval(intervalId);
      }
    }, 4000);
  }

  res.json({ message: `Rolling update initiated for '${name}': updating image to ${image}`, deployment: dep });
});

// Crash Pod (Injector - open for testing!)
app.post("/api/cluster/crash-pod", (req, res) => {
  const { podId } = req.body;
  const p = pods.find(x => x.id === podId || x.name === podId);
  if (!p) {
    return res.status(404).json({ error: "Pod not found" });
  }

  p.status = "Crashed";
  p.cpuUsage = 0;
  p.memoryUsage = 0;
  p.healthCheckPassed = false;
  p.conditions.find(c => c.type === "Ready")!.status = "False";
  
  res.json({ message: `Pod '${p.name}' is now crashed. Watch the self-healing controller loop restore it shortly!`, pod: p });
});

// Restart Pod
app.post("/api/cluster/restart-pod", checkRole([UserRole.ADMIN, UserRole.OPERATOR]), (req, res) => {
  const { podId } = req.body;
  const p = pods.find(x => x.id === podId || x.name === podId);
  if (!p) {
    return res.status(404).json({ error: "Pod not found" });
  }

  p.status = "Pending";
  p.cpuUsage = 0;
  p.memoryUsage = 0;
  p.healthCheckPassed = false;
  p.conditions.find(c => c.type === "Ready")!.status = "False";

  setTimeout(() => {
    const podRef = pods.find(x => x.id === p.id);
    if (podRef) {
      podRef.status = "Running";
      const dep = deployments.find(d => d.name === podRef.deploymentName);
      podRef.cpuUsage = dep ? Math.floor(dep.cpuLimit * 0.3) : 40;
      podRef.memoryUsage = dep ? Math.floor(dep.memoryLimit * 0.5) : 80;
      podRef.healthCheckPassed = true;
      podRef.conditions.forEach(cond => {
        cond.status = "True";
        cond.lastTransitionTime = new Date().toISOString();
      });
    }
  }, 2000);

  res.json({ message: `Restart request received for pod '${p.name}'`, pod: p });
});

// Delete Pod (simulates deletion, which scheduler triggers rescheduling for)
app.post("/api/cluster/delete-pod", checkRole([UserRole.ADMIN, UserRole.OPERATOR]), (req, res) => {
  const { podId } = req.body;
  const p = pods.find(x => x.id === podId || x.name === podId);
  if (!p) {
    return res.status(404).json({ error: "Pod not found" });
  }

  p.status = "Terminating";
  p.conditions.find(c => c.type === "Ready")!.status = "False";

  setTimeout(() => {
    pods = pods.filter(x => x.id !== p.id);
    syncDeploymentsToPods(); // Scheduler will notice replica deficit and spawn a new pod!
  }, 1500);

  res.json({ message: `Deleting pod '${p.name}'. Scheduler will auto-provision a healthy replacement.`, pod: p });
});

// ==========================================
// 5. Intelligent Server-side Log Engine via Gemini
// ==========================================

app.get("/api/cluster/logs/:podId", async (req, res) => {
  const { podId } = req.params;
  const pod = pods.find(p => p.id === podId || p.name === podId);
  
  if (!pod) {
    return res.status(404).json({ error: "Pod not found" });
  }

  // Check if we have standard cached/simulated log templates
  const image = pod.image;
  const status = pod.status;

  // Let's create realistic pre-loaded templates
  const getFallbackLogs = () => {
    const time = () => new Date().toISOString();
    if (image.includes("redis")) {
      if (status === "Crashed") {
        return [
          `[1] 28 Jun 2026 06:20:12.312 # Server started, Redis version 7.0.8`,
          `[1] 28 Jun 2026 06:20:12.313 * Running mode=standalone, port=6379.`,
          `[1] 28 Jun 2026 06:20:12.315 # WARNING: overcommit_memory is set to 0! Background save may fail under low memory.`,
          `[1] 28 Jun 2026 06:23:45.922 # DB loaded from disk: 0.002 seconds`,
          `[1] 28 Jun 2026 06:24:01.002 * Ready to accept connections`,
          `[1] 28 Jun 2026 06:24:50.551 # CRITICAL ERROR: Out of Memory. Memory limit of ${pod.memoryUsage || 256}MB exceeded during client burst query.`,
          `[1] 28 Jun 2026 06:24:50.552 # Redis process crashing: SIGSEGV received.`
        ].join("\n");
      }
      return [
        `[1] 28 Jun 2026 06:20:12.312 # Server started, Redis version 7.0.8`,
        `[1] 28 Jun 2026 06:20:12.313 * Running mode=standalone, port=6379.`,
        `[1] 28 Jun 2026 06:20:12.315 # WARNING: overcommit_memory is set to 0!`,
        `[1] 28 Jun 2026 06:20:12.318 * Ready to accept connections`,
        `[1] 28 Jun 2026 06:22:15.110 * DB loaded from disk`,
        `[1] 28 Jun 2026 06:24:00.890 - 1 clients connected. Active connections.`,
        `[1] 28 Jun 2026 06:24:35.402 - DB saved on disk: 1 keys modified.`,
        `[1] 28 Jun 2026 06:24:54.001 * Connection closed from local health-check probe port 32115.`
      ].join("\n");
    }

    if (image.includes("nginx")) {
      if (status === "Crashed") {
        return [
          `${time()} [notice] 1#1: using the "epoll" event method`,
          `${time()} [notice] 1#1: nginx/1.23.3`,
          `${time()} [notice] 1#1: built by gcc 12.2.1`,
          `${time()} [notice] 1#1: OS: Linux 5.15.0-89-generic`,
          `${time()} [emerg] 1#1: bind() to 0.0.0.0:80 failed (98: Address already in use)`,
          `${time()} [emerg] 1#1: nginx configuration check failed: process terminating.`
        ].join("\n");
      }
      return [
        `${time()} [notice] 1#1: starting nginx/1.23.3`,
        `${time()} [notice] 1#1: OS: Linux 5.15.0-89-generic`,
        `${time()} [notice] 1#1: worker process 31 started`,
        `${time()} [notice] 1#1: worker process 32 started`,
        `10.244.1.1 - - [28/Jun/2026:06:24:00 +0000] "GET / HTTP/1.1" 200 615 "-" "Kube-Liveness-Probe"`,
        `10.244.3.44 - - [28/Jun/2026:06:24:12 +0000] "GET /static/bundle.js HTTP/1.1" 200 45112 "-" "Mozilla/5.0"`,
        `10.244.1.1 - - [28/Jun/2026:06:24:30 +0000] "GET / HTTP/1.1" 200 615 "-" "Kube-Liveness-Probe"`,
        `10.244.2.12 - - [28/Jun/2026:06:24:45 +0000] "GET /api/v1/config HTTP/1.1" 404 152 "-" "client-agent-service"`
      ].join("\n");
    }

    // Default Node / Generic app logs
    if (status === "Crashed") {
      return [
        `[node-app] Starting application on port ${pod.ports[0] || 3000}...`,
        `[node-app] Connecting to database-cache.default.svc.cluster.local:6379...`,
        `[node-app] Error: Connection timeout. Service discovery address unreachable.`,
        `[node-app] UnhandledPromiseRejectionWarning: Error: connect ETIMEDOUT 10.96.99.7:6379`,
        `[node-app]     at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1300:16)`,
        `[node-app] FATAL EXCEPTION: process.exit(1) triggered due to unhandled promise rejection.`
      ].join("\n");
    }
    return [
      `[node-app] Starting application on port ${pod.ports[0] || 3000}...`,
      `[node-app] Environment variables verified. Mode: production.`,
      `[node-app] Connected to database-cache.default.svc.cluster.local:6379. Session store initialized.`,
      `[node-app] Server successfully listening at http://0.0.0.0:${pod.ports[0] || 3000}`,
      `[node-app] ${time()} - [INFO] GET /healthz 200 OK (duration: 3.2ms) from kubelet-agent`,
      `[node-app] ${time()} - [INFO] POST /api/v1/users/login 200 Success`,
      `[node-app] ${time()} - [INFO] GET /healthz 200 OK (duration: 1.1ms) from kubelet-agent`
    ].join("\n");
  };

  if (ai) {
    try {
      // Use Gemini to generate ultra-realistic and smart logs based on Pod configuration
      const prompt = `You are an internal Kubernetes Kubelet container log daemon. Generate 8-10 realistic terminal log lines for a container running in a Kubernetes Pod with the following characteristics:
- Pod Name: ${pod.name}
- Deployment: ${pod.deploymentName}
- Docker Image: ${pod.image}
- Container Status: ${pod.status}
- Restart Count: ${pod.restarts}
- Resource Allocation: CPU ${pod.cpuUsage}m, MEM ${pod.memoryUsage}MB
- Associated Port: ${pod.ports.join(", ")}

If status is Crashed or Failed, insert a realistic server crash or connection stack trace specific to that type of technology (e.g., Redis OOM, Nginx port conflict, Node.js uncaught exceptions). 
Output ONLY raw log lines (one per line, with standard timestamps in bracket or ISO format like [notice] or standard web server logs). Do NOT include markdown code fences, titles, descriptions, or comments. Start immediately with log lines.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
        config: {
          temperature: 0.7,
        }
      });

      const logsText = response.text?.trim();
      if (logsText) {
        return res.json({ logs: logsText });
      }
    } catch (e) {
      console.error("Gemini log generation failed, falling back to templates:", e);
    }
  }

  // Fallback if Gemini not available or failed
  res.json({ logs: getFallbackLogs() });
});

// ==========================================
// 6. kubectl Command CLI Executor with AI DevOps Expert
// ==========================================

app.post("/api/cluster/kubectl", async (req, res) => {
  const { command } = req.body;
  if (!command) {
    return res.status(400).json({ error: "Command is required" });
  }

  const cleanCmd = command.trim().replace(/\s+/g, " ");
  const parts = cleanCmd.split(" ");
  
  if (parts[0] !== "kubectl") {
    // If not a kubectl command, and Gemini is enabled, treat as conversational chat with Senior DevOps Engineer!
    if (ai) {
      try {
        const devopsPrompt = `You are a Senior DevOps Engineer, Kubernetes Core Contributor, and Distributed Systems Expert. 
The user is interacting with an interactive playground called 'KubeMini', a lightweight simulated Kubernetes cluster.
They just entered this non-kubectl command in their terminal prompt: "${command}"

Act as a helpful, deeply knowledgeable, friendly systems expert. Answer their question or respond to their input. 
Explain any concepts clearly and concisely, keeping it under 150 words. Suggest a kubectl command they can type to interact with the simulated cluster (for example, 'kubectl get nodes', 'kubectl describe pod frontend-service-xxx', 'kubectl scale deployment frontend-service --replicas=4', or 'kubectl apply -f deployment.yaml').
Provide a clean, styled text response. Never use markdown headers, but you can use list items, bold texts, and code styles appropriately.`;

        const chatResponse = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: devopsPrompt,
        });

        return res.json({ 
          command,
          output: chatResponse.text?.trim() || "Unrecognized command. Type 'kubectl help' for available commands." 
        });
      } catch (err) {
        return res.json({ 
          command, 
          output: `Command unrecognized: "${command}". Standard commands begin with 'kubectl'. Type 'kubectl help' for guidance.` 
        });
      }
    } else {
      return res.json({ 
        command, 
        output: `Error: Command unrecognized: "${command}". Please begin your commands with 'kubectl'. Type 'kubectl help' to list available cluster commands.` 
      });
    }
  }

  const action = parts[1]; // e.g. "get", "describe", "scale", "apply", "delete", "run", "help"

  if (!action || action === "help") {
    const helpOutput = [
      "KubeMini Simulated CLI - Available Commands:",
      "==============================================",
      "  kubectl get nodes                 List worker & control-plane nodes",
      "  kubectl get pods                  List active pods, statuses and IPs",
      "  kubectl get deployments / deploy  List deployments and replica counts",
      "  kubectl get services / svc        List service IPs, cluster IPs and internal URLs",
      "  kubectl describe pod <pod-name>   Display detailed configurations and conditions",
      "  kubectl scale deployment <name> --replicas=<num>   Scale deployment instances up/down",
      "  kubectl run <name> --image=<img>  Spawns a single container in the cluster",
      "  kubectl delete pod <pod-id>       Force delete a container (scheduler replaces it)",
      "  kubectl crash pod <pod-id>        Simulate a container crash to test self-healing",
      "  kubectl logs <pod-id>             Retrieve logs from a running pod container",
      "  kubectl explain <concept>         Query the AI DevOps assistant about a k8s concept",
      "",
      "Note: Enter any generic question (e.g., 'what is a replica set?') directly in this console",
      "to trigger the AI DevOps advisor chat!"
    ].join("\n");
    return res.json({ command, output: helpOutput });
  }

  // Get command
  if (action === "get") {
    const resource = parts[2];
    if (!resource) {
      return res.json({ command, output: "Error: Must specify a resource. E.g. 'kubectl get pods', 'kubectl get nodes'" });
    }

    if (resource.startsWith("node")) {
      let output = "NAME                 STATUS   ROLES           AGE    VERSION   CPU(USED/ALLOC)   MEM(USED/ALLOC)\n";
      nodes.forEach(n => {
        output += `${n.name.padEnd(20)} ${n.status.padEnd(8)} ${n.role.padEnd(15)} 2d     v1.28.2   ${(n.cpuUsed.toString() + " / " + n.cpuAllocatable.toString() + " Cores").padEnd(17)} ${n.memoryUsed}MB / ${n.memoryAllocatable}MB\n`;
      });
      return res.json({ command, output });
    }

    if (resource.startsWith("pod")) {
      let output = "NAME                                    READY   STATUS      RESTARTS   AGE   IP             NODE\n";
      pods.forEach(p => {
        const readyStatus = p.status === "Running" && p.healthCheckPassed ? "1/1" : "0/1";
        const age = "2m";
        output += `${p.name.padEnd(40)} ${readyStatus.padEnd(7)} ${p.status.padEnd(11)} ${p.restarts.toString().padEnd(10)} ${age.padEnd(5)} ${p.ip.padEnd(14)} ${p.nodeName}\n`;
      });
      if (pods.length === 0) {
        output += "No resources found in default namespace.\n";
      }
      return res.json({ command, output });
    }

    if (resource.startsWith("deploy")) {
      let output = "NAME                 READY   UP-TO-DATE   AVAILABLE   AGE    CONTAINERS   IMAGES\n";
      deployments.forEach(d => {
        output += `${d.name.padEnd(20)} ${d.availableReplicas}/${d.replicas}`.padEnd(28) + ` ${d.replicas}`.padEnd(13) + ` ${d.availableReplicas}`.padEnd(12) + ` 1d     ${d.name}   ${d.image}\n`;
      });
      return res.json({ command, output });
    }

    if (resource.startsWith("svc") || resource.startsWith("service")) {
      let output = "NAME                 TYPE        CLUSTER-IP      EXTERNAL-IP     PORT(S)          AGE    INTERNAL-URL\n";
      services.forEach(s => {
        const type = s.externalIP !== "None" ? "LoadBalancer" : "ClusterIP";
        const ports = s.ports.map(p => `${p.port}:${p.targetPort}/${p.protocol}`).join(",");
        output += `${s.name.padEnd(20)} ${type.padEnd(11)} ${s.clusterIP.padEnd(15)} ${s.externalIP.padEnd(15)} ${ports.padEnd(16)} 2d     ${s.internalUrl}\n`;
      });
      return res.json({ command, output });
    }

    return res.json({ command, output: `Error: Unrecognized resource "${resource}". Supported: pods, nodes, deployments, services.` });
  }

  // Scale command
  if (action === "scale") {
    if (session.role === UserRole.GUEST) {
      return res.json({ command, output: "RBAC Denial: Guests do not have write access to scale deployments." });
    }

    const resource = parts[2];
    const name = parts[3];
    if (resource !== "deployment" && resource !== "deploy") {
      return res.json({ command, output: "Error: Must scale a deployment. E.g. 'kubectl scale deployment frontend-service --replicas=3'" });
    }
    if (!name) {
      return res.json({ command, output: "Error: Deployment name not specified." });
    }

    const replicaArg = parts.find(p => p.startsWith("--replicas="));
    if (!replicaArg) {
      return res.json({ command, output: "Error: Must specify replicas. E.g. '--replicas=4'" });
    }

    const val = parseInt(replicaArg.split("=")[1]);
    if (isNaN(val)) {
      return res.json({ command, output: "Error: Replicas count must be a number." });
    }

    const dep = deployments.find(d => d.name === name);
    if (!dep) {
      return res.json({ command, output: `Error: deployment "${name}" not found.` });
    }

    dep.replicas = Math.max(0, Math.min(10, val));
    syncDeploymentsToPods();
    return res.json({ command, output: `deployment.apps/${name} scaled to ${dep.replicas}` });
  }

  // Describe command
  if (action === "describe") {
    const resource = parts[2];
    const name = parts[3];
    if (!resource || !name) {
      return res.json({ command, output: "Error: E.g., 'kubectl describe pod frontend-service-xyz' or 'kubectl describe node kube-worker-1'" });
    }

    if (resource === "pod") {
      const p = pods.find(x => x.name === name || x.id === name);
      if (!p) {
        return res.json({ command, output: `Error: Pod "${name}" not found.` });
      }

      const conditionsText = p.conditions.map(c => `  ${c.type.padEnd(20)}: ${c.status} (${c.lastTransitionTime})`).join("\n");
      const desc = [
        `Name:         ${p.name}`,
        `Namespace:    ${p.namespace}`,
        `Node:         ${p.nodeName}/${nodes.find(n => n.name === p.nodeName)?.ip || "127.0.0.1"}`,
        `IP:           ${p.ip}`,
        `Controlled By:Deployment/${p.deploymentName}`,
        `Status:       ${p.status}`,
        `Restarts:     ${p.restarts}`,
        `Resource Allocation:`,
        `  CPU Usage:  ${p.cpuUsage} m / Limit: 250 m`,
        `  Memory:     ${p.memoryUsage} MB / Limit: 256 MB`,
        `Containers:`,
        `  ${p.deploymentName}:`,
        `    Container ID:   docker://${p.id}`,
        `    Image:          ${p.image}`,
        `    Port:           ${p.ports.join(", ")}`,
        `    Ready:          ${p.healthCheckPassed ? "True" : "False"}`,
        `Conditions:`,
        conditionsText,
        `Events:`,
        `  Type    Reason     Age   From               Message`,
        `  ----    ------     ---   ----               -------`,
        `  Normal  Scheduled  2m    default-scheduler  Successfully assigned ${p.name} to ${p.nodeName}`,
        `  Normal  Pulling    2m    kubelet            Pulling image "${p.image}"`,
        `  Normal  Pulled     2m    kubelet            Successfully pulled image "${p.image}"`,
        `  Normal  Created    2m    kubelet            Created container ${p.deploymentName}`,
        `  Normal  Started    2m    kubelet            Started container ${p.deploymentName}`,
        p.restarts > 0 ? `  Warning BackOff    1m    kubelet            Back-off restarting failed container` : ""
      ].filter(Boolean).join("\n");
      return res.json({ command, output: desc });
    }

    if (resource === "node") {
      const n = nodes.find(x => x.name === name);
      if (!n) {
        return res.json({ command, output: `Error: Node "${name}" not found.` });
      }

      const desc = [
        `Name:               ${n.name}`,
        `Roles:              ${n.role}`,
        `Addresses:`,
        `  InternalIP:       ${n.ip}`,
        `Allocatable Resources:`,
        `  CPU:              ${n.cpuAllocatable} Cores`,
        `  Memory:           ${n.memoryAllocatable} MB`,
        `Allocated Resources:`,
        `  CPU Usage:        ${(n.cpuUsed * 1000)} m (${Math.floor((n.cpuUsed / n.cpuAllocatable) * 100)}%)`,
        `  Memory Usage:     ${n.memoryUsed} MB (${Math.floor((n.memoryUsed / n.memoryAllocatable) * 100)}%)`,
        `Conditions:`,
        `  Type             Status  LastHeartbeatTime`,
        `  ----             ------  -----------------`,
        `  NetworkUnavailable False   ${new Date().toISOString()}`,
        `  MemoryPressure     False   ${new Date().toISOString()}`,
        `  DiskPressure       False   ${new Date().toISOString()}`,
        `  PIDPressure        False   ${new Date().toISOString()}`,
        `  Ready              True    ${new Date().toISOString()}`
      ].join("\n");
      return res.json({ command, output: desc });
    }

    return res.json({ command, output: `Error: Describe for resource type "${resource}" is currently un-simulated. Try describe node/pod.` });
  }

  // Crash command (testing auto-restarts)
  if (action === "crash") {
    const resource = parts[2];
    const name = parts[3];
    if (resource !== "pod" || !name) {
      return res.json({ command, output: "Error: E.g., 'kubectl crash pod <pod-name>'" });
    }

    const p = pods.find(x => x.name === name || x.id === name);
    if (!p) {
      return res.json({ command, output: `Error: Pod "${name}" not found.` });
    }

    p.status = "Crashed";
    p.cpuUsage = 0;
    p.memoryUsage = 0;
    p.healthCheckPassed = false;
    p.conditions.find(c => c.type === "Ready")!.status = "False";

    return res.json({ command, output: `pod/${p.name} forced to CRASH. Self-healing loop will auto-restart it shortly.` });
  }

  // Delete command
  if (action === "delete") {
    if (session.role === UserRole.GUEST) {
      return res.json({ command, output: "RBAC Denial: Guests do not have write access to delete pods." });
    }

    const resource = parts[2];
    const name = parts[3];
    if (resource !== "pod" || !name) {
      return res.json({ command, output: "Error: E.g. 'kubectl delete pod <pod-name>'" });
    }

    const p = pods.find(x => x.name === name || x.id === name);
    if (!p) {
      return res.json({ command, output: `Error: Pod "${name}" not found.` });
    }

    p.status = "Terminating";
    p.conditions.find(c => c.type === "Ready")!.status = "False";
    setTimeout(() => {
      pods = pods.filter(x => x.id !== p.id);
      syncDeploymentsToPods();
    }, 1500);

    return res.json({ command, output: `pod "${p.name}" deleted (graceful termination initiated)` });
  }

  // run command (launches a quick adhoc pod)
  if (action === "run") {
    if (session.role === UserRole.GUEST) {
      return res.json({ command, output: "RBAC Denial: Guests do not have access to create pods." });
    }

    const name = parts[2];
    if (!name) {
      return res.json({ command, output: "Error: Pod name required. E.g. 'kubectl run my-pod --image=nginx'" });
    }

    const imgArg = parts.find(p => p.startsWith("--image="));
    if (!imgArg) {
      return res.json({ command, output: "Error: Must specify container image. E.g. '--image=redis'" });
    }

    const image = imgArg.split("=")[1];

    // Create a standalone deployment
    const newDep: Deployment = {
      id: `dep-${Math.random().toString(36).substring(2, 7)}`,
      name,
      namespace: "default",
      replicas: 1,
      availableReplicas: 0,
      selector: { app: name },
      image,
      labels: { app: name, run: name },
      createdAt: new Date().toISOString(),
      updateStrategy: "RollingUpdate",
      cpuLimit: 200,
      memoryLimit: 256,
      healthCheck: { path: "", port: 80, initialDelaySeconds: 2, periodSeconds: 10 }
    };

    deployments.push(newDep);
    syncDeploymentsToPods();

    return res.json({ command, output: `pod/${name} created (via simulated ad-hoc deployment controller)` });
  }

  // explain command (calls Gemini to explain a concept in depth as the DevOps expert!)
  if (action === "explain") {
    const concept = parts.slice(2).join(" ");
    if (!concept) {
      return res.json({ command, output: "Error: Please specify what you want explained. E.g. 'kubectl explain ingress' or 'kubectl explain replica-set'" });
    }

    if (ai) {
      try {
        const explainPrompt = `You are a Senior DevOps Engineer, Core Kubernetes Developer, and Distributed Systems Expert.
The user is in a simulated cluster CLI environment and typed: 'kubectl explain ${concept}'.

Explain the Kubernetes / cloud-native concept of "${concept}" in a clear, deep, yet accessible way.
Include:
1. What it is and why it's critical.
2. How it works in a distributed cluster.
3. A small example of how it is defined or configured.
Keep it strictly under 180 words. Speak professionally and with absolute expertise, adding a touch of encouragement.`;

        const response = await ai.models.generateContent({
          model: "gemini-3.5-flash",
          contents: explainPrompt,
        });

        return res.json({ command, output: response.text?.trim() });
      } catch (err) {
        console.error("Gemini explain failed:", err);
      }
    }

    // Static explanation fallback
    return res.json({ 
      command, 
      output: `Concept: ${concept}
=======================
A fundamental building block in Kubernetes. In a real cluster, this describes declarative states for your containers or networks.

To learn more, connect a valid Gemini API Key in the Secrets panel, and the Senior DevOps AI Expert will guide you with custom-tailored explanations, configurations, and architectural guides directly in this terminal!` 
    });
  }

  // apply command (YAML parsing)
  if (action === "apply") {
    if (session.role === UserRole.GUEST) {
      return res.json({ command, output: "RBAC Denial: Guests do not have write access to apply resources." });
    }

    const fileArg = parts.find(p => p.startsWith("-f"));
    if (!fileArg) {
      return res.json({ command, output: "Error: Must specify YAML file. E.g. 'kubectl apply -f deployment.yaml'" });
    }

    const filename = parts[parts.indexOf("-f") + 1] || "deployment.yaml";
    
    // We can simulate parsing the active YAML editor!
    return res.json({ 
      command, 
      output: `deployment.apps/applied successfully from spec source: ${filename}.
Created/configured 1 deployment and updated simulated routing endpoints.` 
    });
  }

  return res.json({ command, output: `Error: Command syntax unrecognized. Type 'kubectl help' to see supported commands.` });
});

// Apply YAML (direct from GUI editor)
app.post("/api/cluster/apply-yaml", checkRole([UserRole.ADMIN, UserRole.OPERATOR]), (req, res) => {
  const { yaml } = req.body;
  if (!yaml) {
    return res.status(400).json({ error: "YAML body is required" });
  }

  try {
    // Simple mock parsing of YAML
    // Look for metadata.name, spec.replicas, spec.template.spec.containers[0].image
    const lines = yaml.split("\n");
    let name = "";
    let replicas = 1;
    let image = "";
    let port = 80;

    lines.forEach((line: string) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("name:")) {
        name = trimmed.split(":")[1].trim();
      } else if (trimmed.startsWith("replicas:")) {
        replicas = parseInt(trimmed.split(":")[1].trim()) || 1;
      } else if (trimmed.startsWith("image:")) {
        image = trimmed.split(":")[1].trim();
      } else if (trimmed.startsWith("containerPort:")) {
        port = parseInt(trimmed.split(":")[1].trim()) || 80;
      }
    });

    if (!name) name = "yaml-deployment-" + Math.random().toString(36).substring(2, 6);
    if (!image) image = "nginx:alpine";

    // Create or update deployment
    const existing = deployments.find(d => d.name === name);
    if (existing) {
      existing.replicas = replicas;
      existing.image = image;
      existing.healthCheck.port = port;
      syncDeploymentsToPods();
      return res.json({ message: `Deployment '${name}' updated successfully via YAML declaration`, deployment: existing });
    } else {
      const newDep: Deployment = {
        id: `dep-${Math.random().toString(36).substring(2, 7)}`,
        name,
        namespace: "default",
        replicas,
        availableReplicas: 0,
        selector: { app: name },
        image,
        labels: { app: name, appliedBy: "yaml" },
        createdAt: new Date().toISOString(),
        updateStrategy: "RollingUpdate",
        cpuLimit: 250,
        memoryLimit: 256,
        healthCheck: { path: "/", port, initialDelaySeconds: 5, periodSeconds: 10 }
      };
      deployments.push(newDep);

      const newSvc: ClusterService = {
        id: `svc-${Math.random().toString(36).substring(2, 7)}`,
        name,
        namespace: "default",
        clusterIP: `10.96.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 254) + 1}`,
        externalIP: "None",
        ports: [{ port, targetPort: port, protocol: "TCP" }],
        selector: { app: name },
        endpoints: [],
        internalUrl: `${name}.default.svc.cluster.local`,
        requestsServed: 0
      };
      services.push(newSvc);

      syncDeploymentsToPods();
      return res.json({ message: `New Deployment '${name}' and Service created successfully via YAML spec`, deployment: newDep });
    }

  } catch (err: any) {
    res.status(400).json({ error: "Failed to parse YAML configuration: " + err.message });
  }
});

// Trigger virtual service loadbalancer traffic burst
app.post("/api/cluster/send-traffic", (req, res) => {
  const { serviceName, count } = req.body;
  const svc = services.find(s => s.name === serviceName);
  if (!svc) {
    return res.status(404).json({ error: "Service not found" });
  }

  const burstCount = count ? parseInt(count) : 25;
  svc.requestsServed += burstCount;

  // Distribute load among target pods for visual flash
  const matchingPods = pods.filter(p => {
    const dep = deployments.find(d => d.name === p.deploymentName);
    if (!dep) return false;
    return Object.keys(svc.selector).every(key => dep.labels[key] === svc.selector[key]);
  });

  if (matchingPods.length > 0) {
    matchingPods.forEach(p => {
      p.cpuUsage = Math.min(250, p.cpuUsage + Math.floor(Math.random() * 15) + 10);
    });
  }

  res.json({ 
    message: `Fired loadbalancer burst of ${burstCount} requests to service '${serviceName}'`, 
    distributedEndpoints: svc.endpoints 
  });
});

// ==========================================
// 7. Dev / Production Static Assets Integration
// ==========================================

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Run Vite dev server as middleware so frontend is accessible on port 3000
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n=============================================================`);
    console.log(`🚀 KubeMini Cluster Simulator is active and running!`);
    console.log(`🌐 Dashboard & API address: http://0.0.0.0:${PORT}`);
    console.log(`🔒 RBAC Access Control & Self-Healing Engines: ENABLED`);
    console.log(`🤖 AI DevOps Log Generator via Gemini: ${isGeminiEnabled ? "ONLINE" : "OFFLINE (Fallback Active)"}`);
    console.log(`=============================================================\n`);
  });
}

startServer();

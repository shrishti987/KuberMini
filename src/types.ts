export enum UserRole {
  ADMIN = "admin",
  OPERATOR = "operator",
  GUEST = "guest"
}

export interface UserSession {
  username: string;
  role: UserRole;
}

export interface ClusterNode {
  id: string;
  name: string;
  status: "Ready" | "NotReady";
  role: "control-plane" | "worker";
  cpuAllocatable: number; // in cores
  cpuUsed: number;
  memoryAllocatable: number; // in MB
  memoryUsed: number;
  ip: string;
  podsCount: number;
}

export interface PodCondition {
  type: "Initialized" | "Ready" | "ContainersReady" | "PodScheduled";
  status: "True" | "False";
  lastTransitionTime: string;
}

export interface Pod {
  id: string;
  name: string;
  deploymentName: string;
  namespace: string;
  nodeName: string;
  image: string;
  status: "Running" | "Pending" | "Terminating" | "Crashed" | "Failed";
  restarts: number;
  cpuUsage: number; // in milli-cores, e.g. 50
  memoryUsage: number; // in MB
  ip: string;
  createdAt: string;
  ports: number[];
  conditions: PodCondition[];
  healthCheckPassed: boolean;
}

export interface Deployment {
  id: string;
  name: string;
  namespace: string;
  replicas: number;
  availableReplicas: number;
  selector: Record<string, string>;
  image: string;
  labels: Record<string, string>;
  createdAt: string;
  updateStrategy: "RollingUpdate" | "Recreate";
  cpuLimit: number; // milli-cores
  memoryLimit: number; // MB
  healthCheck: {
    path: string;
    port: number;
    initialDelaySeconds: number;
    periodSeconds: number;
  };
}

export interface ClusterService {
  id: string;
  name: string;
  namespace: string;
  clusterIP: string;
  externalIP: string;
  ports: { port: number; targetPort: number; protocol: string }[];
  selector: Record<string, string>;
  endpoints: string[]; // List of pod IPs
  internalUrl: string; // Service discovery hostname, e.g. redis.default.svc.cluster.local
  requestsServed: number;
}

export interface ClusterStats {
  totalCpu: number;
  usedCpu: number;
  totalMemory: number;
  usedMemory: number;
  requestRate: number; // simulated QPS
}

export interface ClusterState {
  nodes: ClusterNode[];
  deployments: Deployment[];
  pods: Pod[];
  services: ClusterService[];
  stats: ClusterStats;
  session: UserSession;
}

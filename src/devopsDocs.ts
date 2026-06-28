export interface Milestone {
  title: string;
  description: string;
  tasks: string[];
}

export interface CodeModule {
  filename: string;
  language: string;
  description: string;
  code: string;
}

export const systemArchitecture = {
  summary: "This distributed system implements a declarative-state cluster controller modeled directly on Kubernetes' control loop. It decouples administrative intent from direct worker instruction by maintaining an in-memory or persisted state store (the 'etcd' API server equivalent), a scheduler, and isolated execution loop loops.",
  components: [
    {
      name: "API Server",
      role: "The single source of truth. Exposes CRUD REST endpoints. Authenticates incoming requests and enforces Role-Based Access Control (RBAC) policies on all cluster state modifications."
    },
    {
      name: "Controller Manager",
      role: "Runs active control loops that continuously reconcile the 'current state' (actual running pods) with the 'desired state' (configured deployments and replica configurations)."
    },
    {
      name: "Scheduler",
      role: "Assigns newly declared pods to appropriate Worker Nodes based on resource constraints (CPU/RAM allocatable capacity) and load-balancing placement policies."
    },
    {
      name: "Worker Node (Kubelet equivalent)",
      role: "Hosts container runtime, manages active container lifecycles, reports resource health metrics back to the Controller, and executes self-healing auto-restarts upon container faults."
    }
  ],
  asciiDiagram: `
+----------------------------------------------------------------------------+
|                             CONTROL PLANE (Controller)                     |
|                                                                            |
|   +-------------------+       +------------------+       +-------------+   |
|   |   CLIENT / CLI    | ----> |    API SERVER    | <---> | STATE STORE |   |
|   |    (kubectl)      |  REST |    (w/ RBAC)     |       |   (etcd)    |   |
|   +-------------------+       +------------------+       +-------------+   |
|                                        |                        ^          |
|                                        v Watch                  | Report   |
|                               +------------------+              |          |
|                               | CONTROLLER LOOP  | -------------+          |
|                               +------------------+                         |
|                                        |                                   |
|                                        v Schedule                          |
|                               +------------------+                         |
|                               |    SCHEDULER     |                         |
|                               +------------------+                         |
+----------------------------------------|-----------------------------------+
                                         | Distribute
                                         v
+----------------------------------------------------------------------------+
|                                WORKER NODES                                |
|                                                                            |
|    +------------------------+  +------------------------+  +----------+    |
|    |     kube-worker-1      |  |     kube-worker-2      |  |   ...    |    |
|    |  +------------------+  |  |  +------------------+  |  |          |    |
|    |  | Kubelet Agent    |  |  |  | Kubelet Agent    |  |  |          |    |
|    |  | (Docker Daemon)  |  |  |  | (Docker Daemon)  |  |  |          |    |
|    |  +------------------+  |  |  +------------------+  |  |          |    |
|    |  | Pod [Nginx Instance]|  |  | Pod [API backend]  |  |  |          |    |
|    |  +------------------+  |  |  +------------------+  |  |          |    |
|    +------------------------+  +------------------------+  +----------+    |
+----------------------------------------------------------------------------+
`
};

export const folderStructure = `
kube-mini-deployment-system/
├── dist/                          # Compiled build output
├── .github/
│   └── workflows/
│       └── ci-cd.yml              # CI/CD pipelines (Docker Build & Deploy)
├── src/
│   ├── main.ts                    # Nest.js Bootstrap Entrypoint
│   ├── app.module.ts              # Nest.js Core Root Module
│   ├── auth/
│   │   ├── auth.module.ts         # Authentication & RBAC Module
│   │   ├── auth.guard.ts          # RBAC JWT & Role Verification Guard
│   │   ├── roles.decorator.ts     # Meta @Roles() mapping decorator
│   │   └── user-roles.enum.ts     # UserRole enum (Admin, Operator, Guest)
│   ├── controller/
│   │   ├── controller.module.ts   # Central Controller Orchestration Module
│   │   ├── api.controller.ts      # REST Endpoints for Deployments & CLI Commands
│   │   ├── scheduler.service.ts   # Pod Placement & Bin-packing Scheduling engine
│   │   └── cluster-state.store.ts # In-Memory or Redis-based State Store
│   ├── worker/
│   │   ├── worker.module.ts       # Worker agent node modules
│   │   ├── agent.service.ts       # Worker Kubelet daemon agent (metrics, reporting)
│   │   └── docker.service.ts      # Docker SDK client (Spawns, monitors actual containers)
│   └── types.ts                   # Unified types definitions
├── deployment.yaml                # Sample application deployment manifest
├── docker-compose.yaml            # Local development orchestration configuration
├── Dockerfile                     # Multi-stage production container build definition
└── package.json                   # Dependency configurations
`;

export const milestones: Milestone[] = [
  {
    title: "Milestone 1: Central State Store & REST API Server",
    description: "Build the foundational state storage, REST endpoints, and RBAC authentication guards.",
    tasks: [
      "Establish Node.js / Nest.js project structure and dependencies.",
      "Create NestJS AuthGuard and Roles Decorator to filter Admin vs Operator vs Guest permissions.",
      "Implement ClusterState database model for tracking Nodes, Deployments, Pods and Services.",
      "Build REST endpoints to support listing, scaling, and deleting deployments."
    ]
  },
  {
    title: "Milestone 2: Placement Scheduler Engine",
    description: "Implement a resource-aware scheduler that assigns Pod workloads to the healthiest Worker Nodes.",
    tasks: [
      "Develop scheduling metrics tracker calculating available CPU/RAM capacity per Node.",
      "Write scheduler placement logic with filtering (Ready Nodes only) and scoring (least-loaded nodes).",
      "Connect Scheduler to deployment creation loop to assign Pod placements seamlessly."
    ]
  },
  {
    title: "Milestone 3: Docker-Backed Worker Agent",
    description: "Write the low-level Docker integrations to manage actual host containers, health probes, and metrics.",
    tasks: [
      "Integrate Dockerode SDK in NestJS to start, stop, and inspect Docker containers on host machines.",
      "Implement a local Kubelet loop that performs period-based health probes (Liveness/Readiness probes).",
      "Build auto-restart policy thread that pulls logs and restarts failed containers automatically."
    ]
  },
  {
    title: "Milestone 4: Load Balancer & Rolling Update Controller",
    description: "Implement advanced operations including real-time traffic balancing and rolling zero-downtime updates.",
    tasks: [
      "Implement a custom ingress proxy routing requests to pod endpoints with round-robin load distribution.",
      "Code the Rolling Update state machine: spawn new image container, wait for pass-health-checks, terminate old container, repeat.",
      "Establish complete monitoring and terminal dashboard dashboard interfaces."
    ]
  }
];

export const codeModules: CodeModule[] = [
  {
    filename: "src/auth/auth.guard.ts",
    language: "typescript",
    description: "Nest.js Role-Based Access Control (RBAC) Guard that extracts user context and verifies role policies.",
    code: `import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../types';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.get<UserRole[]>('roles', context.getHandler());
    if (!requiredRoles) {
      return true; // No roles required for this endpoint
    }

    const request = context.switchToHttp().getRequest();
    const user = request.headers['x-user-context'] 
      ? JSON.parse(request.headers['x-user-context'] as string)
      : null;

    if (!user) {
      throw new ForbiddenException('User context is missing. Please authenticate.');
    }

    const hasPermission = requiredRoles.includes(user.role);
    if (!hasPermission) {
      throw new ForbiddenException(\`RBAC Access Denied: Role '\${user.role}' lacks permissions.\`);
    }

    return true;
  }
}`
  },
  {
    filename: "src/controller/api.controller.ts",
    language: "typescript",
    description: "Central REST Endpoint controller which acts as the API Server for administrative actions.",
    code: `import { Controller, Get, Post, Body, UseGuards, Headers, HttpException, HttpStatus } from '@nestjs/common';
import { RolesGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRole, DeploymentDto } from '../types';
import { ClusterStateStore } from './cluster-state.store';
import { SchedulerService } from './scheduler.service';

@Controller('api/cluster')
@UseGuards(RolesGuard)
export class ApiController {
  constructor(
    private stateStore: ClusterStateStore,
    private scheduler: SchedulerService
  ) {}

  @Get('state')
  getClusterState() {
    return this.stateStore.getSnapshot();
  }

  @Post('deploy')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  async deployApplication(@Body() dto: DeploymentDto) {
    // 1. Save Deployment Intent
    const deployment = this.stateStore.saveDeployment(dto);
    
    // 2. Invoke Scheduler to assign placements
    for (let i = 0; i < dto.replicas; i++) {
      const bestNode = this.scheduler.findBestNode(dto.cpuLimit, dto.memoryLimit);
      await this.stateStore.createPod({
        deploymentName: dto.name,
        nodeName: bestNode,
        image: dto.image,
        status: 'Pending'
      });
    }

    return { message: 'Deployment and replica allocation completed', deployment };
  }

  @Post('scale')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  async scaleDeployment(@Body() dto: { name: string; replicas: number }) {
    const deployment = this.stateStore.getDeployment(dto.name);
    if (!deployment) {
      throw new HttpException('Deployment not found', HttpStatus.NOT_FOUND);
    }

    const currentReplicas = this.stateStore.getActivePods(dto.name).length;
    const diff = dto.replicas - currentReplicas;

    if (diff > 0) {
      // Scale up
      for (let i = 0; i < diff; i++) {
        const bestNode = this.scheduler.findBestNode(deployment.cpuLimit, deployment.memoryLimit);
        await this.stateStore.createPod({
          deploymentName: dto.name,
          nodeName: bestNode,
          image: deployment.image,
          status: 'Pending'
        });
      }
    } else if (diff < 0) {
      // Scale down
      await this.stateStore.terminatePods(dto.name, Math.abs(diff));
    }

    this.stateStore.updateDeploymentReplicas(dto.name, dto.replicas);
    return { message: \`Scaled deployment \${dto.name} to \${dto.replicas}\` };
  }
}`
  },
  {
    filename: "src/worker/docker.service.ts",
    language: "typescript",
    description: "Low-level Docker API integrations that execute container processes and fetch status metrics.",
    code: `import { Injectable, OnModuleInit } from '@nestjs/common';
import * as Docker from 'dockerode';
import { Pod } from '../types';

@Injectable()
export class DockerService implements OnModuleInit {
  private docker: Docker;

  onModuleInit() {
    this.docker = new Docker({ socketPath: '/var/run/docker.sock' });
  }

  async createAndStartContainer(pod: Pod): Promise<string> {
    const container = await this.docker.createContainer({
      Image: pod.image,
      name: pod.id,
      HostConfig: {
        PortBindings: pod.ports.reduce((acc, port) => {
          acc[\`\${port}/tcp\`] = [{ HostPort: \`\${port}\` }];
          return acc;
        }, {}),
        Memory: pod.memoryUsage * 1024 * 1024, // Byte conversion
        CpuQuota: pod.cpuUsage * 1000 // CPU limits
      }
    });

    await container.start();
    return container.id;
  }

  async stopAndKillContainer(containerId: string): Promise<void> {
    const container = this.docker.getContainer(containerId);
    await container.stop();
    await container.remove();
  }

  async getContainerMetrics(containerId: string) {
    const container = this.docker.getContainer(containerId);
    const stats = await container.stats({ stream: false });
    
    // CPU Calculations
    const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
    const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
    const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * 100 : 0;

    // Memory Usage
    const memoryUsed = stats.memory_stats.usage / (1024 * 1024); // MB

    return { cpuPercent, memoryUsed };
  }
}`
  },
  {
    filename: "src/worker/agent.service.ts",
    language: "typescript",
    description: "Kubelet replica running as a controller daemon thread that validates health metrics and performs restarts.",
    code: `import { Injectable, OnModuleInit } from '@nestjs/common';
import { DockerService } from './docker.service';
import { ClusterStateStore } from '../controller/cluster-state.store';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class WorkerAgentService implements OnModuleInit {
  constructor(
    private docker: DockerService,
    private stateStore: ClusterStateStore,
    private http: HttpService
  ) {}

  onModuleInit() {
    // Periodically reconcile local running containers with desired state & perform health-checks
    setInterval(() => this.reconcileLocalContainers(), 5000);
  }

  private async reconcileLocalContainers() {
    const localPods = this.stateStore.getPodsScheduledForNode(process.env.NODE_NAME);

    for (const pod of localPods) {
      if (pod.status === 'Running') {
        // 1. Perform liveness/readiness http probe
        const isHealthy = await this.performHttpProbe(pod);
        
        if (!isHealthy) {
          console.warn(\`Health check failed for pod \${pod.id}. Status: Dead.\`);
          this.stateStore.updatePodStatus(pod.id, 'Crashed');
          
          // 2. Trigger self-healing restart
          await this.docker.stopAndKillContainer(pod.dockerContainerId);
          const newContainerId = await this.docker.createAndStartContainer(pod);
          this.stateStore.updatePodContainerId(pod.id, newContainerId);
          this.stateStore.updatePodStatus(pod.id, 'Running');
        }
      }
    }
  }

  private async performHttpProbe(pod: any): Promise<boolean> {
    if (!pod.healthCheckPath) return true; // Simple port ping
    try {
      const response = await firstValueFrom(
        this.http.get(\`http://\${pod.ip}:\${pod.port}\${pod.healthCheckPath}\`, { timeout: 1500 })
      );
      return response.status === 200;
    } catch {
      return false;
    }
  }
}`
  }
];

export const deploymentGuide = {
  dockerCompose: `version: "3.8"

services:
  # The Cluster Controller plane hosting the API server & REST router
  kube-control-plane:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: kube-control-plane
    ports:
      - "3000:3000"
    environment:
      - NODE_ENV=production
      - GEMINI_API_KEY=\${GEMINI_API_KEY}
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    networks:
      - kubemini-internal

  # Worker node 1 running container daemons and Kubelet metrics
  kube-worker-1:
    image: node:18-alpine
    container_name: kube-worker-1
    environment:
      - NODE_NAME=kube-worker-1
      - CONTROLLER_URL=http://kube-control-plane:3000
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    networks:
      - kubemini-internal
    depends_on:
      - kube-control-plane

networks:
  kubemini-internal:
    driver: bridge`,

  githubActions: `name: KubeMini CI/CD Pipeline

on:
  push:
    branches: [ "main" ]

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    
    steps:
    - name: Checkout Code
      uses: actions/checkout@v3

    - name: Set up Node.js
      uses: actions/setup-node@v3
      with:
        node-version: 18
        cache: 'npm'

    - name: Run Linter & Audit
      run: |
        npm install
        npm run lint

    - name: Log in to Google Cloud Registry
      uses: google-github-actions/auth@v1
      with:
        credentials_json: \${{ secrets.GCP_SA_KEY }}

    - name: Build & Publish Production Docker Image
      run: |
        docker build -t gcr.io/\${{ secrets.GCP_PROJECT_ID }}/kubemini:latest .
        docker push gcr.io/\${{ secrets.GCP_PROJECT_ID }}/kubemini:latest

    - name: Rolling Deploy to Cloud Run / Kubernetes
      run: |
        gcloud run deploy kubemini-cluster \\
          --image gcr.io/\${{ secrets.GCP_PROJECT_ID }}/kubemini:latest \\
          --region us-central1 \\
          --allow-unauthenticated`
};

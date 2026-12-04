import { useRef, useState } from "react";
import { Play, RefreshCw, Square } from "lucide-react";
import getDeploymentStatusApi from "@/api/deployment/getDeploymentStatusApi";
import lifecycleServiceApi, { ServiceLifecycleAction } from "@/api/services/lifecycleServiceApi";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { alert } from "@/lib/alert";
import { errorMessage } from "@/lib/error";
import useServicesContext from "@/pages/ui/services/context/ServicesContext";
import { DeploymentStatus } from "@/pages/ui/services/models/deployment";
import { Service } from "@/pages/ui/services/models/service";

export function isExposedService(service: Service) {
  return (service.expose?.api_port?.length ?? 0) > 0 || (service.expose?.nodePort?.length ?? 0) > 0;
}

export function useServiceLifecycleActions() {
  const { setServices } = useServicesContext();
  const pendingRef = useRef(new Set<string>());
  const [pending, setPending] = useState<Set<string>>(new Set());

  async function run(service: Service, operation: () => Promise<DeploymentStatus>) {
    if (pendingRef.current.has(service.name)) return;
    pendingRef.current.add(service.name);
    setPending(new Set(pendingRef.current));
    try {
      const deployment = await operation();
      setServices((services) =>
        services.map((item) => item.name === service.name ? { ...item, deployment } : item)
      );
    } finally {
      pendingRef.current.delete(service.name);
      setPending(new Set(pendingRef.current));
    }
  }

  async function loadDeployment(service: Service) {
    try {
      await run(service, () => getDeploymentStatusApi(service.name));
    } catch (error) {
      alert.error(`Error getting deployment status: ${errorMessage(error)}`);
    }
  }

  async function handleLifecycleService(service: Service, action: ServiceLifecycleAction) {
    try {
      await run(service, async () => {
        const deployment = await lifecycleServiceApi(service.name, action);
        alert.success(`Service ${action} completed successfully`);
        return deployment;
      });
    } catch (error) {
      alert.error(`Error running ${action} on service: ${errorMessage(error)}`);
    }
  }

  return { pending, loadDeployment, handleLifecycleService };
}

interface Props {
  service: Service;
  disabled?: boolean;
  onAction: (action: ServiceLifecycleAction) => void;
}

export default function ServiceLifecycleActions({ service, disabled = false, onAction }: Props) {
  const isStopped = service.deployment?.state === "stopped";

  return (
    <>
      <DropdownMenuItem disabled={disabled} onClick={() => onAction(isStopped ? "start" : "stop")}>
        {isStopped ? <Play className="mr-2 h-4 w-4" /> : <Square className="mr-2 h-4 w-4" />}
        <span>{isStopped ? "Start" : "Stop"}</span>
      </DropdownMenuItem>
      {!isStopped && (
        <DropdownMenuItem disabled={disabled} onClick={() => onAction("restart")}>
          <RefreshCw className="mr-2 h-4 w-4" />
          <span>Restart</span>
        </DropdownMenuItem>
      )}
    </>
  );
}

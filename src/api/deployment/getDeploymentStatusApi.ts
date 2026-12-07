import axios from "axios";
import { DeploymentStatus } from "@/pages/ui/services/models/deployment";

async function getDeploymentStatusApi(serviceName: string, signal?: AbortSignal) {
  const response = await axios.get(`/system/services/${serviceName}/deployment`, { signal });

  return response.data as DeploymentStatus;
}

export default getDeploymentStatusApi;

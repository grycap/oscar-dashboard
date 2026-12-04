import { ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getExposedServiceUrl, isVersionLower } from "@/lib/utils";
import { pollServiceHealth } from "@/lib/serviceHealth";
import { Service } from "@/pages/ui/services/models/service";
import { Link } from "react-router-dom";
import OscarColors from "@/styles";
import { useAuth } from "@/contexts/AuthContext";


function SimpleServiceRedirectButton({
  className,
  service,
  endpoint,
  additionalExposedPathArgs,
  healthcheckPath = "",
  axios = false,
}: {
  className?: string;
  service: Service;
  endpoint: string;
  additionalExposedPathArgs?: string;
  healthcheckPath?: string;
  axios?: boolean;
}) {
  const [isAlive, setIsAlive] = useState<boolean | null>(null);
  const { authData, systemConfig, clusterInfo } = useAuth();
  const redirectLink = getExposedServiceUrl(endpoint, service.name, interpolateVariables(service, additionalExposedPathArgs), systemConfig?.config);
  const serviceIsStopped = service.deployment?.state === "stopped";

  const safeHealthcheckPath = healthcheckPath.startsWith("/") ? healthcheckPath.slice(1).trim() : healthcheckPath
  const healthcheckLink = getExposedServiceUrl(endpoint, service.name, safeHealthcheckPath, systemConfig?.config);
  const clusterVersion = clusterInfo?.version;
  const configReady = !!systemConfig;
  const { endpoint: authEndpoint, token, user, password } = authData;
      
  /**
   * Interpolate variables in the additionalExposedPathArgs string.
   * This function replaces variables in the format {{ variableName }} with their corresponding values from the
   * service's environment variables or service properties. It supports variables prefixed with "env." for environment variables and "service."
   * example: evn.MY_VAR or service.token
   */
  function interpolateVariables(service: Service, additionalExposedPathArgs?: string) {
    if (!additionalExposedPathArgs) return "";

    return additionalExposedPathArgs.replace(/{{\s*([^}]+)\s*}}/g, (_, variableName) => {
      const splitVariable = variableName.split(".");
      const prefix = splitVariable[0];
      const variableKey = splitVariable[1];
      switch (prefix) {
        case "env":
          return service.environment.variables[variableKey] ?? "";
        case "service":
          const serviceValue = (service[variableKey as keyof Service]);
          return typeof serviceValue === "string" ? serviceValue : "";
        default:
          return "";
      }
    });
  }

  useEffect(() => {
    const controller = new AbortController();
    const checkStatus = async () => {
      setIsAlive(null);
      if (!configReady || !clusterVersion) return;

      if (serviceIsStopped) {
        setIsAlive(false);
        return;
      }

      if (isVersionLower(clusterVersion, "3.6.4")) {
        setIsAlive(true);
        return;
      }
      try {
        const status = await pollServiceHealth(healthcheckLink, {
          endpoint: authEndpoint,
          serviceName: service.name,
          token,
          username: user,
          password,
          signal: controller.signal,
          transport: axios ? "axios" : "fetch",
          delay: 10000,
          attempts: 20,
        });
        if (!controller.signal.aborted) {
          setIsAlive(status);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error(`Health check failed for ${service.name}:`, error);
          setIsAlive(false);
        }
      }
    };
    void checkStatus();
    return () => controller.abort();
  }, [service.name, serviceIsStopped, healthcheckLink, configReady, clusterVersion, authEndpoint, token, user, password, axios]);

  if (serviceIsStopped) {
    return (
      <span
        className={`${className ?? ""} cursor-not-allowed opacity-40`}
        title="Service is stopped"
      >
        <ExternalLink />
      </span>
    );
  }

  return isAlive ? (
    <Link
      className={`${className ?? ""}`}
      to={redirectLink}
      target="_blank"
    >
      <ExternalLink />
    </Link>
  ) : (
    <Loader2 className={`animate-spin ${className ?? ""}`} color={OscarColors.DarkGrayText} />
  );
}

export default SimpleServiceRedirectButton;

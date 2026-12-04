import { ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getExposedServiceUrl, isVersionLower } from "@/lib/utils";
import { pollServiceHealth } from "@/lib/serviceHealth";
import { Service } from "@/pages/ui/services/models/service";
import OscarColors from "@/styles";
import { useAuth } from "@/contexts/AuthContext";
import getDeploymentStatusApi from "@/api/deployment/getDeploymentStatusApi";
import { interpolateVariables } from "./interpolation";


function ServiceRedirectButton({
  className,
  service,
  endpoint,
  additionalExposedPathArgs,
  authActionPathArgs,
  targetExposedPath,
  healthcheckPath = "",
}: {
  className?: string;
  service: Service;
  endpoint: string;
  additionalExposedPathArgs?: string;
  authActionPathArgs?: string;
  targetExposedPath?: string;
  healthcheckPath?: string;
}) {
  const [isAlive, setIsAlive] = useState<boolean | null>(null);
  const [redirectLink, setRedirectLink] = useState<string>("");
  const [authActionLink, setAuthActionLink] = useState<string>("");
  const { authData, systemConfig, clusterInfo } = useAuth();

  const safeHealthcheckPath = healthcheckPath.startsWith("/") ? healthcheckPath.slice(1).trim() : healthcheckPath
  const healthcheckLink = getExposedServiceUrl(endpoint, service.name, safeHealthcheckPath, systemConfig?.config);
  const exposedBaseLink = getExposedServiceUrl(endpoint, service.name, "", systemConfig?.config);
  const deploymentState = service.deployment?.state;
  const serviceIsStopped = deploymentState === "stopped";
  const clusterVersion = clusterInfo?.version;
  const configReady = !!systemConfig;
  const { endpoint: authEndpoint, token, user, password } = authData;
      
  function buildExposedUrl(pathArgs?: string) {
    if (!pathArgs) {
      return exposedBaseLink;
    }

    const safePathArgs = pathArgs.startsWith("/")
      ? pathArgs.slice(1)
      : pathArgs;

    return `${exposedBaseLink}${safePathArgs}`;
  }

  function submitAuthFormAndRedirect() {
    const targetName = `oscar-filebrowser-${Date.now()}`;
    const popup = window.open("about:blank", targetName);

    if (!popup) {
      return;
    }

    popup.document.write("<!doctype html><title>Opening FileBrowser</title><p>Opening FileBrowser...</p>");
    const form = document.createElement("form");
    form.method = "POST";
    form.action = authActionLink;
    form.target = targetName;
    form.style.display = "none";
    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);

    window.setTimeout(() => {
      popup.location.href = redirectLink;
    }, 800);
  }

  function openForwardAuthenticatedService() {
    if (!authData.token) {
      window.alert("This service requires an OIDC login. Sign in to the OSCAR Dashboard with the configured identity provider.");
      return;
    }

    const popup = window.open("about:blank", `oscar-forward-auth-${Date.now()}`);
    if (!popup) {
      return;
    }
    popup.opener = null;
    popup.document.write("<!doctype html><title>Opening service</title><p>Opening service...</p>");
    popup.document.close();

    const targetUrl = new URL(redirectLink);
    const form = document.createElement("form");
    form.method = "POST";
    form.action = `${endpoint}/system/services/${encodeURIComponent(service.name)}/auth`;
    form.target = popup.name;
    form.style.display = "none";

    const tokenInput = document.createElement("input");
    tokenInput.type = "hidden";
    tokenInput.name = "token";
    tokenInput.value = authData.token;
    form.appendChild(tokenInput);

    const returnInput = document.createElement("input");
    returnInput.type = "hidden";
    returnInput.name = "return_to";
    returnInput.value = `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;
    form.appendChild(returnInput);

    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
  }

  async function handleRedirectClick() {
    if (service.expose.set_auth && service.expose.auth_type === "forward") {
      openForwardAuthenticatedService();
      return;
    }

    if (!authActionLink) {
      window.open(redirectLink, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      const response = await fetch(authActionLink, {
        method: "POST",
        mode: "cors",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`Authentication request failed with status ${response.status}`);
      }

      window.open(redirectLink, "_blank", "noopener,noreferrer");
    } catch (error) {
      console.warn("Falling back to form-based service authentication", error);
      submitAuthFormAndRedirect();
    }
  }

  useEffect(() => {
    let isMounted = true;
    if (!configReady || !clusterVersion) {
      return;
    }

    const buildRedirectLink = async () => {
      const interpolatedArgs = await interpolateVariables(
        service,
        additionalExposedPathArgs
      );
      const interpolatedAuthActionArgs = await interpolateVariables(
        service,
        authActionPathArgs
      );

      if (isMounted) {
        setRedirectLink(buildExposedUrl(targetExposedPath ?? interpolatedArgs));
        setAuthActionLink(
          interpolatedAuthActionArgs ? buildExposedUrl(interpolatedAuthActionArgs) : ""
        );
      }
    };

    void buildRedirectLink().catch((error) => {
      if (isMounted) {
        console.error(`Failed to build redirect URL for ${service.name}:`, error);
        setRedirectLink("");
        setAuthActionLink("");
      }
    });
    return () => {
      isMounted = false;
    };
  }, [configReady, clusterVersion, service, exposedBaseLink, additionalExposedPathArgs, authActionPathArgs, targetExposedPath]);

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

      if (deploymentState === "ready") {
        setIsAlive(true);
        return;
      }

      try {
        const deploymentStatus = await getDeploymentStatusApi(service.name, controller.signal);
        if (controller.signal.aborted) return;
        if (deploymentStatus.state === "ready") {
          setIsAlive(true);
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn(`Deployment status check failed for ${service.name}:`, error);
      }

      try {
        const status = await pollServiceHealth(healthcheckLink, {
          endpoint: authEndpoint,
          serviceName: service.name,
          token,
          username: user,
          password,
          signal: controller.signal,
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
  }, [configReady, clusterVersion, deploymentState, service.name, serviceIsStopped, healthcheckLink, authEndpoint, token, user, password]);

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

  return isAlive && redirectLink ? (
    <button
      type="button"
      className={`${className ?? ""}`}
      onClick={handleRedirectClick}
      style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }}
    >
      <ExternalLink />
    </button>
  ) : (
    <Loader2 className={`animate-spin ${className ?? ""}`} color={OscarColors.DarkGrayText} />
  );
}

export default ServiceRedirectButton;

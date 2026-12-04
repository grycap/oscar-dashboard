import { Service } from "../../../models/service";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { alert } from "@/lib/alert";
import { MoreVertical, Activity, Play, Key, Edit, Trash, Download } from "lucide-react";
import OscarColors from "@/styles";
import { ServiceLifecycleAction } from "@/api/services/lifecycleServiceApi";
import { downloadString, getFDLAndScriptText } from "@/lib/utils";
import ServiceLifecycleActions, { isExposedService } from "@/components/ServiceLifecycleActions";

interface Props {
  service: Service;
  handleDeleteService: () => void;
  handleEditService: () => void;
  handleInvokeService: () => void;
  handleLogs: () => void;
  handleLifecycleService: (action: ServiceLifecycleAction) => void;
  lifecycleIsLoading?: boolean;
}

export default function MoreActionsPopover({
  service,
  handleDeleteService,
  handleEditService,
  handleInvokeService,
  handleLogs,
  handleLifecycleService,
  lifecycleIsLoading = false,
}: Props) {
  function handleDownloadFdlORScript(service: Service, type: "fdl" | "script") {
    
    const { fdlText, scriptText } = getFDLAndScriptText(service);
    const content = type === "fdl" ? fdlText : scriptText;
    downloadString(content, `${service.name}${type === "fdl" ? ".yaml" : "-script.sh"}`);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild title="More actions">
        <Button variant={"link"} size="icon" tooltipLabel="More Actions">
          <MoreVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[220px] overflow-y-auto min-h-0 max-h-[var(--radix-dropdown-menu-content-available-height)]">
        <DropdownMenuLabel>
          <div className="flex flex-col">
            <span className="text-sm font-normal text-muted-foreground">
              {service.name}
            </span>
            <span className="font-semibold">Service options</span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleLogs}>
          <Activity className="mr-2 h-4 w-4" />
          <div className="flex flex-col">
            <span>Logs</span>            
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleInvokeService}>
          <Play className="mr-2 h-4 w-4" />
          <div className="flex flex-col">
            <span>Invoke</span>            
          </div>
        </DropdownMenuItem>
        {isExposedService(service) && (
          <>
            <DropdownMenuSeparator />
            <ServiceLifecycleActions
              service={service}
              disabled={lifecycleIsLoading}
              onAction={handleLifecycleService}
            />
          </>
        )}
        <DropdownMenuItem 
          onClick={() => {
            navigator.clipboard.writeText(service?.token || "");
            alert.success("Token copied to clipboard");
          }}
        >
          <Key className="mr-2 h-4 w-4" />
          <div className="flex flex-col">
            <span>Copy Token</span>          
          </div>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => handleDownloadFdlORScript(service, "fdl")}>
          <Download className="mr-2 h-4 w-4" />
          <span>Download FDL</span>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!service.script} onClick={() => handleDownloadFdlORScript(service, "script")}>
          <Download className="mr-2 h-4 w-4" />
          <span>Download Script</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleEditService}>
          <Edit className="mr-2 h-4 w-4" />
          <span>Edit</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="text-destructive"
          style={{ color: OscarColors.Red }}
          onClick={handleDeleteService}
        >
          <Trash className="mr-2 h-4 w-4" />
          <span>Delete</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

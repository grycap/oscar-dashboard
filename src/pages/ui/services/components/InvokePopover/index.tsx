"use client";

import { useState, useRef, useEffect, useId } from "react";
import JSZip from "jszip";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import Editor from "@/components/ThemedEditor";
import {
  Upload,
  FileText,
  Image as ImageIcon,
  ArrowLeft,
  Trash2,
  ArrowRight,
  Terminal,
  Download,
  FileWarningIcon,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import useServicesContext from "../../context/ServicesContext";
import { Service } from "../../models/service";
import { alert } from "@/lib/alert";
import { useAuth } from "@/contexts/AuthContext";
import RequestButton from "@/components/RequestButton";
import invokeServiceSync from "@/api/invoke/invokeServiceSync";
import {
  decodeBase64ToBytes,
  detectBinaryMimeType,
  extractBase64Payload,
} from "@/lib/utils";
import { getMimeTypeFromPath } from "@/lib/mimeType";
import { errorMessage } from "@/lib/error";
import { getEditableLanguage } from "@/lib/mimeType";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

type View = "upload" | "editor" | "response";
type RequestFileType = "text" | "image" | "binary";
type ResponseType = "text" | "image" | "file" | "zip";
type ZipPreviewType = "text" | "image" | "pdf" | "other";

interface ZipEntryPreview {
  name: string;
  mimeType: string;
  previewType: ZipPreviewType;
}

interface Props {
  service?: Service;
  triggerRenderer?: React.ReactNode;
}

export function InvokePopover({ service, triggerRenderer }: Props) {
  const { formService } = useServicesContext();
  const { authData } = useAuth();
  const currentService = service ?? formService;
  const encodingSwitchId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [sendBinary, setSendBinary] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [fileType, setFileType] = useState<RequestFileType | null>(null);
  const [currentView, setCurrentView] = useState<View>("upload");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("plaintext");
  const [response, setResponse] = useState<string>("");
  const [responsePayloadBase64, setResponsePayloadBase64] = useState<string>("");
  const [responsePayloadMimeType, setResponsePayloadMimeType] = useState<string>("");
  const [responseDownloadUrl, setResponseDownloadUrl] = useState<string>("");
  const [responseDownloadName, setResponseDownloadName] = useState<string>("");
  const [zipArchive, setZipArchive] = useState<JSZip | null>(null);
  const [zipEntries, setZipEntries] = useState<ZipEntryPreview[]>([]);
  const [selectedZipEntryName, setSelectedZipEntryName] = useState<string>("");
  const [zipPreviewType, setZipPreviewType] = useState<ZipPreviewType>("other");
  const [zipPreviewText, setZipPreviewText] = useState<string>("");
  const [zipPreviewUrl, setZipPreviewUrl] = useState<string>("");
  const [zipPreviewLoading, setZipPreviewLoading] = useState<boolean>(false);

  const [responseType, setResponseType] = useState<ResponseType>("text");

  const getBlobData = (bytes: Uint8Array) =>
    bytes.buffer instanceof ArrayBuffer
      ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      : Uint8Array.from(bytes).buffer;

  const getZipEntryPreviewType = (mimeType: string): ZipPreviewType => {
    if (mimeType.startsWith("image/")) return "image";
    if (mimeType === "application/pdf") return "pdf";
    if (
      mimeType.startsWith("text/") ||
      mimeType === "application/json" ||
      mimeType === "application/xml" ||
      mimeType === "application/yaml" ||
      mimeType === "application/javascript"
    ) {
      return "text";
    }
    return "other";
  };

  function fileFormatWarrgingView() {
    return (
      <div className="flex items-center justify-center h-full w-full">
        <Alert variant="destructive" className="max-w-md border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200">
          <div className="flex flex-col items-center text-center">
          <FileWarningIcon className="h-6 w-6 mb-2" />
          <AlertDescription className="mt-1 text-sm">
            Preview and editing are not available for this file type.
          </AlertDescription>
          </div>
        </Alert>
      </div>
    );
  }

  const handleFileUpload = (uploadedFile: File) => {
    setFile(uploadedFile);
    setFileContent("");

    const editableLanguage = getEditableLanguage(uploadedFile);

    if (editableLanguage) {
      setFileType("text");
      setSelectedLanguage(editableLanguage);

      const reader = new FileReader();
      reader.onload = (e) => {
        setFileContent(e.target?.result as string);
      };
      reader.readAsText(uploadedFile);
      return;
    } else if (uploadedFile.type.startsWith("image/")) {
      setFileType("image");
    } else {
      setFileType("binary");
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const droppedFile = event.dataTransfer.files[0];
    if (droppedFile) {
      handleFileUpload(droppedFile);
    }
  };

  const handleEditorChange = (value: string | undefined) => {
    if (value !== undefined) {
      setFileContent(value);
    }
  };

  const invokeService = async () => {
    if (!file && fileType !== "text" && fileContent === "") {
      return;
    }

    const modifiedFile = fileType === "text" || !file
      ? new File([fileContent], file?.name ?? "file.txt", {
        type: file?.type ?? "text/plain",
      })
      : file!;

    if (modifiedFile.size === 0) {return;}
    try {
      const token = authData.token ?? currentService?.token;
      const responseLocal = await invokeServiceSync({
        file: modifiedFile,
        serviceName: currentService?.name,
        token,
        endpoint: authData.endpoint,
        encoding: sendBinary ? "binary" : "base64",
      });
      const responseString = responseLocal as string;
      setResponse(responseString);
      setResponsePayloadBase64("");
      setResponsePayloadMimeType("");
      setResponseDownloadName("");
      setZipArchive(null);
      setZipEntries([]);
      setSelectedZipEntryName("");

      if (responseString.trim() !== "") {
        if (responseString.startsWith("data:image/")) {
          const [dataUriPrefix, dataUriPayload = ""] = responseString.split(",");
          const mimeType = dataUriPrefix
            .replace(/^data:/, "")
            .replace(/;base64$/, "");
          setResponsePayloadBase64(dataUriPayload);
          setResponsePayloadMimeType(mimeType);
          setResponseType("image");
        } else {
          const base64Payload = extractBase64Payload(responseString);
          const bytes = base64Payload
            ? decodeBase64ToBytes(base64Payload)
            : null;
          const mimeType = bytes ? detectBinaryMimeType(bytes) : null;

          if (
            base64Payload &&
            bytes &&
            mimeType &&
            mimeType !== "application/octet-stream"
          ) {
            setResponsePayloadBase64(base64Payload);
            setResponsePayloadMimeType(mimeType);
            if (mimeType === "application/zip") {
              setResponseDownloadName(`${currentService?.name ?? "response"}.zip`);
              setResponseType("zip");
            } else if (mimeType.startsWith("image/")) {
              setResponseType("image");
            } else {
              const extension =
                mimeType === "application/pdf"
                  ? "pdf"
                  : mimeType.startsWith("text/")
                    ? "txt"
                    : "bin";
              setResponseDownloadName(
                `${currentService?.name ?? "response"}.${extension}`
              );
              setResponseType("file");
            }
          } else {
            setResponseType("text");
          }
        }
      }
      setCurrentView("response");
    } catch (error) {
      alert.error(`Error invoking service: ${errorMessage(error)}`);
    }
  };

  const removeFile = () => {
    setFile(null);
    setFileType(null);
    setFileContent("");
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + " bytes";
    else if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    else return (bytes / 1048576).toFixed(1) + " MB";
  };

  const renderUploadView = () => (
    <div className="grid h-full min-h-0 w-full grid-cols-1 overflow-y-auto">
      {!file ? (
        <>
          <input
            type="file"
            ref={fileInputRef}
            onChange={(e) => {
              const selectedFile = e.target.files?.[0];
              if (selectedFile) handleFileUpload(selectedFile);
            }}
            className="hidden"
          />
          <div className="grid min-h-0 grid-cols-1 grid-rows-[1fr_auto] gap-4">
            <div className="flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center transition-colors hover:border-teal-600 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:bg-slate-900"
              role="button"
              tabIndex={0}
              aria-label="Choose a file to invoke the service"
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
            >
              <span className="rounded-lg bg-white p-3 text-teal-700 shadow-sm dark:bg-slate-800 dark:text-teal-300">
                <Upload className="h-6 w-6" />
              </span>
              <div>
                <p className="font-medium">Choose a file to invoke the service</p>
                <p className="mt-1 text-sm text-muted-foreground">Drag and drop a file here, or browse your computer.</p>
              </div>
            </div>
            <div className="flex justify-center items-center">
              <Button
                variant="outline"
                onClick={() => {
                  setCurrentView("editor");
                  setFile(null);
                  setFileType("text");
                  setSelectedLanguage("plaintext");
                }}
              >
                Use the code editor instead
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="grid min-h-0 min-w-0 grid-cols-1 grid-rows-[auto_1fr] rounded-xl border bg-slate-50 w-full h-full p-4 dark:bg-slate-900/50">
          <div className="flex flex-col items-start gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 max-w-full items-center gap-2">
              {fileType === "image" ? (
                <ImageIcon className="h-5 w-5 shrink-0" />
              ) : (
                <FileText className="h-5 w-5 shrink-0" />
              )}
              <span className="truncate font-medium" title={file.name}>{file.name}</span>
              <span className="shrink-0 text-sm text-muted-foreground">
                ({formatFileSize(file.size)})
              </span>
            </div>
            <div className="flex flex-wrap gap-2 sm:justify-end">
              {fileType === "text" && (
                <Button
                  variant="outline"
                  onClick={() => setCurrentView("editor")}
                >
                  Edit in code editor
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              )}
              <Button variant="destructive" onClick={removeFile}>
                <Trash2 className="h-4 w-4 mr-2" /> Remove
              </Button>
            </div>
          </div>
          {fileType === "image" && (
            <div className="grid min-h-0 grid-cols-1 grid-rows-[auto_1fr] gap-2 pt-4">
              <h4 className="text-md font-semibold mb-2">Preview</h4>
              <img
                src={URL.createObjectURL(file)}
                alt="Uploaded file"
                className="max-h-full max-w-full rounded object-contain"
              />
            </div>
          )}
          {fileType === "binary" && fileFormatWarrgingView()}
          {fileType === "text" && (
            <div className="flex min-h-0 flex-col pt-4">
              <h4 className="mb-2 text-sm font-medium">File preview</h4>
              <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-white p-3 text-sm dark:bg-slate-950">
                {fileContent}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (response) {
    console.log("Response:", response);
  }

  const [responseFileContent, setResponseFileContent] = useState<string>("");
  useEffect(() => {
    if (!responsePayloadBase64) {
      setResponseFileContent("");
      return;
    }

    const bytes = decodeBase64ToBytes(responsePayloadBase64);
    if (!bytes) {
      setResponseFileContent(response);
      return;
    }

    if (responseType === "file") {
      try {
        const decodedContent = new TextDecoder().decode(bytes);
        setResponseFileContent(decodedContent);
      } catch (error) {
        setResponseFileContent("Binary file ready to download.");
      }
    }

    if (responseType === "zip") {
      setResponseFileContent("ZIP file ready to download.");
    }
  }, [response, responsePayloadBase64, responseType]);

  useEffect(() => {
    if (!responsePayloadBase64 || !responsePayloadMimeType) {
      if (responseDownloadUrl) {
        URL.revokeObjectURL(responseDownloadUrl);
      }
      setResponseDownloadUrl("");
      return;
    }

    const bytes = decodeBase64ToBytes(responsePayloadBase64);
    if (!bytes) {
      return;
    }

    const blobData = getBlobData(bytes);
    const blob = new Blob([blobData], { type: responsePayloadMimeType });
    const nextUrl = URL.createObjectURL(blob);

    setResponseDownloadUrl((previousUrl) => {
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl);
      }
      return nextUrl;
    });

    return () => {
      URL.revokeObjectURL(nextUrl);
    };
  }, [responsePayloadBase64, responsePayloadMimeType]);

  useEffect(() => {
    if (responsePayloadMimeType !== "application/zip" || !responsePayloadBase64) {
      setZipArchive(null);
      setZipEntries([]);
      setSelectedZipEntryName("");
      return;
    }

    let isMounted = true;

    async function loadZipArchive() {
      const bytes = decodeBase64ToBytes(responsePayloadBase64);
      if (!bytes) return;

      const archive = await JSZip.loadAsync(getBlobData(bytes));
      const entries = Object.values(archive.files)
        .filter((entry) => !entry.dir)
        .map((entry) => {
          const mimeType = getMimeTypeFromPath(entry.name) || "application/octet-stream";
          return {
            name: entry.name,
            mimeType,
            previewType: getZipEntryPreviewType(mimeType),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      if (!isMounted) return;

      setZipArchive(archive);
      setZipEntries(entries);
      setSelectedZipEntryName((current) =>
        current && entries.some((entry) => entry.name === current)
          ? current
          : (entries[0]?.name ?? "")
      );
    }

    loadZipArchive().catch((error) => {
      console.error("Error parsing ZIP response:", error);
      if (!isMounted) return;
      setZipArchive(null);
      setZipEntries([]);
      setSelectedZipEntryName("");
    });

    return () => {
      isMounted = false;
    };
  }, [responsePayloadBase64, responsePayloadMimeType]);

  useEffect(() => {
    setZipPreviewUrl((previousUrl) => {
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl);
      }
      return "";
    });

    if (!zipArchive || !selectedZipEntryName) {
      setZipPreviewText("");
      setZipPreviewType("other");
      return;
    }

    let isMounted = true;
    const currentArchive = zipArchive;
    setZipPreviewLoading(true);

    async function loadZipEntryPreview() {
      const entry = currentArchive.file(selectedZipEntryName);
      const entryMeta = zipEntries.find((item) => item.name === selectedZipEntryName);
      if (!entry || !entryMeta) {
        if (!isMounted) return;
        setZipPreviewType("other");
        setZipPreviewText("");
        setZipPreviewLoading(false);
        return;
      }

      if (entryMeta.previewType === "text") {
        const text = await entry.async("text");
        if (!isMounted) return;

        if (entryMeta.mimeType === "application/json") {
          try {
            setZipPreviewText(JSON.stringify(JSON.parse(text), null, 2));
          } catch (_error) {
            setZipPreviewText(text);
          }
        } else {
          setZipPreviewText(text);
        }

        setZipPreviewType("text");
        setZipPreviewLoading(false);
        return;
      }

      if (entryMeta.previewType === "image" || entryMeta.previewType === "pdf") {
        const bytes = await entry.async("uint8array");
        if (!isMounted) return;

        const url = URL.createObjectURL(
          new Blob([getBlobData(bytes)], { type: entryMeta.mimeType })
        );
        setZipPreviewUrl(url);
        setZipPreviewText("");
        setZipPreviewType(entryMeta.previewType);
        setZipPreviewLoading(false);
        return;
      }

      if (!isMounted) return;
      setZipPreviewType("other");
      setZipPreviewText("");
      setZipPreviewLoading(false);
    }

    loadZipEntryPreview().catch((error) => {
      console.error("Error loading ZIP entry preview:", error);
      if (!isMounted) return;
      setZipPreviewType("other");
      setZipPreviewText("");
      setZipPreviewLoading(false);
    });

    return () => {
      isMounted = false;
    };
  }, [selectedZipEntryName, zipArchive, zipEntries]);

  const handleDownloadResponse = () => {
    if (!responseDownloadUrl) return;

    const anchor = document.createElement("a");
    anchor.href = responseDownloadUrl;
    anchor.download = responseDownloadName || `${currentService?.name ?? "response"}.bin`;
    anchor.click();
  };

  const handleDownloadZipEntry = async () => {
    if (!zipArchive || !selectedZipEntryName) return;

    const entry = zipArchive.file(selectedZipEntryName);
    if (!entry) return;

    const bytes = await entry.async("uint8array");
    const mimeType =
      zipEntries.find((item) => item.name === selectedZipEntryName)?.mimeType ||
      "application/octet-stream";
    const url = URL.createObjectURL(
      new Blob([getBlobData(bytes)], { type: mimeType })
    );

    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = selectedZipEntryName.split("/").pop() || "download";
    anchor.click();

    URL.revokeObjectURL(url);
  };

  const renderEditorView = () => (
    <div className="grid h-full min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] w-full gap-3">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <Button
          variant="outline"
          onClick={() => setCurrentView("upload")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Upload
        </Button>
        <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
          <SelectTrigger aria-label="Editor language" className="w-full sm:w-48">
            <SelectValue placeholder="Select a language" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="plaintext">Plain Text</SelectItem>
            <SelectItem value="markdown">Markdown</SelectItem>
            <SelectItem value="yaml">YAML</SelectItem>
            <SelectItem value="json">JSON</SelectItem>
            <SelectItem value="xml">XML</SelectItem>
            <SelectItem value="python">Python</SelectItem>
            <SelectItem value="javascript">JavaScript</SelectItem>
            <SelectItem value="typescript">TypeScript</SelectItem>
            <SelectItem value="shell">Shell</SelectItem>
            <SelectItem value="html">HTML</SelectItem>
            <SelectItem value="css">CSS</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="min-h-0 overflow-hidden rounded-lg border">
        <Editor
          height="100%"
          width="100%"
          language={selectedLanguage}
          value={fileContent}
          onChange={handleEditorChange}
          options={{ minimap: { enabled: false } }}
        />
      </div>
    </div>
  );

  const renderResponseView = () => {
    return (
      <div className="grid grid-cols-1 grid-rows-[auto_1fr] w-full h-full gap-2 min-h-0">
        <Select
          value={responseType}
          onValueChange={(value) =>
            setResponseType(value as ResponseType)
          }
        >
          <SelectTrigger aria-label="Response type" className="w-[100px]">
            <SelectValue placeholder="Select a response type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="text">Text</SelectItem>
            {responsePayloadMimeType.startsWith("image/") && (
              <SelectItem value="image">Image</SelectItem>
            )}
            {responsePayloadMimeType === "application/zip" && (
              <SelectItem value="zip">ZIP</SelectItem>
            )}
            {responsePayloadMimeType &&
              responsePayloadMimeType !== "application/zip" &&
              !responsePayloadMimeType.startsWith("image/") && (
                <SelectItem value="file">File</SelectItem>
              )}
          </SelectContent>
        </Select>
        <div className="h-full w-full min-h-0">
          {responseType === "text" && (
            <div
              className="h-full overflow-y-auto whitespace-pre-wrap break-words"
            >
              {response}
            </div>
          )}
          {responseType === "image" && (
            <div className="h-full overflow-auto">
              <img
                src={`data:${responsePayloadMimeType || "image/png"};base64,${responsePayloadBase64}`}
                alt="Response"
                className="max-w-full"
              />
            </div>
          )}
          {responseType === "file" && (
            <div
              className="flex h-full w-full min-h-0 flex-col gap-3"
            >
              <div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words">
              {responseFileContent}
              </div>
              {responseDownloadUrl && (
                <div>
                  <Button variant="outline" onClick={handleDownloadResponse}>
                    <Download className="h-4 w-4 mr-2" />
                    Download file
                  </Button>
                </div>
              )}
            </div>
          )}
          {responseType === "zip" && (
            <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 h-full min-h-0 overflow-y-auto">
              <div className="border rounded-md overflow-hidden min-h-[220px]">
                <div className="flex items-center justify-between p-3 border-b bg-muted/50">
                  <div>
                    <p className="font-medium">ZIP contents</p>
                    <p className="text-xs text-muted-foreground">
                      {zipEntries.length} files
                    </p>
                  </div>
                  {responseDownloadUrl && (
                    <Button variant="outline" size="sm" onClick={handleDownloadResponse}>
                      <Download className="h-4 w-4 mr-2" />
                      ZIP
                    </Button>
                  )}
                </div>
                <div className="max-h-[50vh] overflow-auto">
                  {zipEntries.map((entry) => (
                    <button
                      key={entry.name}
                      type="button"
                      className={`w-full text-left px-3 py-2 border-b hover:bg-muted/50 ${
                        selectedZipEntryName === entry.name ? "bg-muted" : ""
                      }`}
                      onClick={() => setSelectedZipEntryName(entry.name)}
                    >
                      <div className="font-medium truncate">
                        {entry.name.split("/").pop() || entry.name}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {entry.name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="border rounded-md min-h-[220px] overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-3 border-b bg-muted/50">
                  <div>
                    <p className="font-medium">Preview</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {selectedZipEntryName || "Select a file from the ZIP"}
                    </p>
                  </div>
                  {selectedZipEntryName && (
                    <Button variant="outline" size="sm" onClick={handleDownloadZipEntry}>
                      <Download className="h-4 w-4 mr-2" />
                      File
                    </Button>
                  )}
                </div>
                <div className="flex-1 min-h-0 overflow-auto p-3">
                  {!selectedZipEntryName && (
                    <div className="h-full flex items-center justify-center text-muted-foreground">
                      Select a file to preview it before downloading.
                    </div>
                  )}
                  {selectedZipEntryName && zipPreviewLoading && (
                    <div className="h-full flex items-center justify-center text-muted-foreground">
                      Loading preview...
                    </div>
                  )}
                  {selectedZipEntryName && !zipPreviewLoading && zipPreviewType === "text" && (
                    <pre className="whitespace-pre-wrap break-words text-sm">
                      {zipPreviewText}
                    </pre>
                  )}
                  {selectedZipEntryName && !zipPreviewLoading && zipPreviewType === "image" && zipPreviewUrl && (
                    <div className="h-full flex items-center justify-center">
                      <img
                        src={zipPreviewUrl}
                        alt={selectedZipEntryName}
                        className="max-h-[52vh] w-auto rounded"
                      />
                    </div>
                  )}
                  {selectedZipEntryName && !zipPreviewLoading && zipPreviewType === "pdf" && zipPreviewUrl && (
                    <iframe
                      src={zipPreviewUrl}
                      title={selectedZipEntryName}
                      className="w-full h-[52vh] border-0"
                    />
                  )}
                  {selectedZipEntryName && !zipPreviewLoading && zipPreviewType === "other" && (
                    <div className="h-full flex items-center justify-center text-center text-muted-foreground px-6">
                      Preview is not available for this file type. You can still
                      download the selected file or the full ZIP.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const resetForm = () => {
    setFile(null);
    setFileContent("");
    setFileType(null);
    setSendBinary(false);
    setCurrentView("upload");
    setSelectedLanguage("plaintext");
    setResponse("");
    setResponsePayloadBase64("");
    setResponsePayloadMimeType("");
    setResponseDownloadName("");
    setZipArchive(null);
    setZipEntries([]);
    setSelectedZipEntryName("");
    setZipPreviewType("other");
    setZipPreviewText("");
    setZipPreviewLoading(false);
    if (zipPreviewUrl) {
      URL.revokeObjectURL(zipPreviewUrl);
    }
    setZipPreviewUrl("");
    if (responseDownloadUrl) {
      URL.revokeObjectURL(responseDownloadUrl);
    }
    setResponseDownloadUrl("");
    setResponseType("text");
  };

  useEffect(() => {
    if (!isOpen) {
      resetForm();
    }
  }, [isOpen]);

  return (
    <Dialog modal open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {triggerRenderer ?? (
          <Button variant="outline">
            <Terminal className="h-4 w-4 mr-2" />
            Invoke
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="grid h-[min(90dvh,760px)] w-[calc(100%-1rem)] max-w-5xl grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-xl p-0 shadow-2xl">
        <DialogHeader className="space-y-0 border-b px-5 py-5 pr-12 text-left sm:px-6 sm:pr-12">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-teal-50 p-2 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              <Terminal className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="break-words">Invoke service: {currentService?.name}</DialogTitle>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {currentView === "response" ? "Review the service response." : "Choose the request content and how to send it."}
              </p>
            </div>
          </div>
          {currentView !== "response" && (
            <div className="flex flex-wrap items-center gap-2 pt-4">
              <span className="mr-1 text-sm font-medium">Request encoding</span>
              <span className="text-sm text-muted-foreground">Base64</span>
              <Switch
                id={encodingSwitchId}
                checked={sendBinary}
                onCheckedChange={setSendBinary}
                aria-label="Send request as binary"
              />
              <Label htmlFor={encodingSwitchId} className="cursor-pointer">Binary</Label>
            </div>
          )}
        </DialogHeader>
        <div className="min-h-0 overflow-hidden px-5 py-4 sm:px-6">
          {currentView === "upload" && renderUploadView()}
          {currentView === "editor" && renderEditorView()}
          {currentView === "response" && renderResponseView()}
        </div>
        <div className="flex items-center justify-end border-t bg-slate-50 px-5 py-4 dark:bg-slate-900/50 sm:px-6">
          {currentView !== "response" ? (
            <RequestButton variant="mainGreen" request={invokeService}>
              Invoke Service
            </RequestButton>
          ) : (
            <Button className="ml-auto" variant="outline" onClick={() => resetForm()}>
              <ArrowLeft className="h-4 w-4 mr-2" /> Go back
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

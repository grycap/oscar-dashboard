import { DeploymentSummary } from "./deployment";

export type ServiceFilter = {
  value: string;
  type: ServiceFilterBy;
  onlyOwned: boolean;
  onlyPrivate: boolean;
  onlyPublic: boolean;
  onlyRestricted: boolean;
};

export enum ServiceFilterBy {
  Name = "Name",
  Image = "Image",
  Owner = "Owner",
  Visibility = "Visibility",
  //Type = "Type",
}

export const ServiceFilterByKey: Record<ServiceFilterBy, keyof Service> = {
  [ServiceFilterBy.Name]: "name",
  [ServiceFilterBy.Image]: "image",
  [ServiceFilterBy.Owner]: "owner",
  [ServiceFilterBy.Visibility]: "visibility",
  //[ServiceFilterBy.Type]: "",
};

export interface StorageProviders {
  s3?: Record<string, AWSStorageProvider>;
  minio?: Record<string, MinioStorageProvider>;
  onedata?: Record<string, OnedataStorageProvider>;
  webdav?: Record<string, WebdavStorageProvider>;
  rucio?: Record<string, RucioStorageProvider>;
}

export type StorageProviderType = keyof StorageProviders;

//In frontend the type is specified to improve type checking
export type StorageProvider = {
  type: StorageProviderType;
  id: string;
} & (
  | AWSStorageProvider
  | MinioStorageProvider
  | OnedataStorageProvider
  | WebdavStorageProvider
  | RucioStorageProvider
);

export type AWSStorageProvider = {
  access_key: string;
  secret_key: string;
  region: string;
};

export type MinioStorageProvider = {
  endpoint: string;
  region: string;
  secret_key: string;
  access_key: string;
  verify: boolean;
};

export type OnedataStorageProvider = {
  oneprovider_host: string;
  token: string;
  space: string;
};

export type WebdavStorageProvider = {
  hostname: string;
  login: string;
  password: string;
};

export type RucioStorageProvider = {
  host: string;
  auth_host: string;
  account: string;
  rse: string;
  refresh_token: string;
  oidc_audience: string;
  token_endpoint: string;
};

interface Clusters {
  id: {
    endpoint: string;
    auth_user: string;
    auth_password: string;
    ssl_verify: boolean;
  };
}

export interface StoragePath {
  storage_provider: string;
  path: string;
  suffix: string[];
  prefix: string[];
}

interface Replica {
  type: string;
  cluster_id: string;
  service_name: string;
  url: string;
  ssl_verify: boolean;
  priority: number;
  headers: Record<string, string>;
}

interface Synchronous {
  mode?: "" | "script" | "http"
  min_scale: number;
  max_scale: number;
}

export enum LOG_LEVEL {
  CRITICAL = "CRITICAL",
  ERROR = "ERROR",
  WARNING = "WARNING",
  INFO = "INFO",
  DEBUG = "DEBUG",
  NOTSET = "NOTSET",
}

export interface Bucket {
  bucket_name: string;
	visibility?: Bucket_visibility | Bucket_visibility.private;
	allowed_users: string[];
  owner?: string;
  metadata?: {
    from_service?: string;
    owner?: string;
    owner_name?: string;
  };
}

export enum Bucket_visibility {
  private = "private",
  restricted = "restricted",
  public = "public",
}

export enum ServiceVisibility {
  private = "private",
  restricted = "restricted",
  public = "public",
}

export interface VolumeStatus {
  phase?: string;
  message?: string;
  attachment_count?: number;
}

export interface VolumeAttachmentReference {
  service_name: string;
  mount_path: string;
}

export interface ManagedVolume {
  name: string;
  namespace?: string;
  pvc_name?: string;
  size?: string;
  owner_user?: string;
  created_by_service?: string;
  creation_mode?: string;
  lifecycle_policy?: string;
  attachments?: VolumeAttachmentReference[];
  status: VolumeStatus;
}

export interface ManagedVolumeCreateRequest {
  name: string;
  size: string;
}

export interface ServiceVolumeConfig {
  name?: string;
  size?: string;
  mount_path: string;
  lifecycle_policy?: string;
}

export interface Service {
  allowed_users: string[];
  visibility?: ServiceVisibility;
  name: string;
  cluster_id: string;
  memory: string;
  cpu: string;
  enable_gpu: boolean;
  total_memory: string;
  total_cpu: string;
  synchronous: Synchronous;
  replicas: Replica[];
  rescheduler_threshold: string;
  token: string;
  log_level: LOG_LEVEL;
  image: string;
  interlink_node_name: string;
  image_rules: [];
  alpine: boolean;
  script?: string;
  image_pull_secrets: string[];
  environment: {
    variables: Record<string, string>;
    secrets: Record<string, string>;
  };
  annotations: Record<string, string>;
  labels: Record<string, string>;
  input: StoragePath[];
  output: StoragePath[];
  owner: string;
  storage_providers: StorageProviders;
  clusters: Clusters;
  vo?: string;
  mount?: {
    path: string;
    storage_provider: string;
  };
  deployment?: DeploymentSummary;
  volume?: ServiceVolumeConfig;
  model_serving?: ModelServing;
  expose: {
    min_scale: number,
    max_scale: number,
    api_port: number[],
    cpu_threshold: number,
    rewrite_target: boolean,
    nodePort: number[],
    default_command: boolean,
    set_auth: boolean
    health_path: string;
    auth_type?: "basic" | "forward";
    probe_mode?: string;
  };
}

export interface TmpService extends Omit<Service, "expose"> {
  expose: {
    min_scale: number,
    max_scale: number,
    api_port: number[] | number,
    cpu_threshold: number,
    rewrite_target: boolean,
    nodePort: number[] | number,
    default_command: boolean,
    set_auth: boolean
    health_path: string;
    auth_type?: "basic" | "forward";
    probe_mode?: string;
  };
}

export interface ModelServing { // Inference or LLM Inference can be specified, but not both at the same time
  inference?: KServeInference; 
  llm_inference?: KServeLLMInference;
}

export interface KServeInference {
  model_format: string;
  runtime_image: string;
  api_version: string;
  
  source: string;
  min_scale?: number;
  max_scale?: number;
  args?: string[];
  set_auth?: boolean;
}

export interface KServeLLMInference {
  runtime_image: string;

  source: string;
  min_scale?: number;
  max_scale?: number;
  args?: string[];
  set_auth?: boolean;
}

export enum ServiceTab {
  Settings = 0,
  Logs = 1,
}

export enum ServiceFormTab {
  General,
  Storage,
}

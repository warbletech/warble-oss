variable "subscription_id" {
  description = "Azure subscription ID"
  type        = string
  default     = "e9d9f7e7-3129-4818-ad29-bb4db08ebc08"
}

variable "location" {
  description = "Azure region"
  type        = string
  default     = "eastus"
}

variable "resource_group_name" {
  description = "Resource group for the AKS cluster"
  type        = string
  default     = "warble-oss-rg"
}

variable "cluster_name" {
  description = "AKS cluster name"
  type        = string
  default     = "warble-oss"
}

variable "kubernetes_version" {
  description = "Kubernetes version"
  type        = string
  default     = "1.35"
}

variable "environment" {
  description = "Environment label"
  type        = string
  default     = "production"
}

variable "system_node_count" {
  description = "Fixed node count for system pool (runs kube-system only)"
  type        = number
  default     = 3
}

variable "system_vm_size" {
  description = "VM size for system node pool"
  type        = string
  default     = "Standard_DC4as_v5"  # 4 vCPU, 16 GB — allowed in sponsored sub
}

variable "workload_vm_size" {
  description = "VM size for general workload pool"
  type        = string
  default     = "Standard_DC8as_v5"  # 8 vCPU, 32 GB — Airflow, MLflow, OpenFaaS
}

variable "gpu_vm_size" {
  description = "VM size for GPU spot pool (NC-series T4)"
  type        = string
  default     = "Standard_NC4as_T4_v3"  # 4 vCPU, 28 GB, 1x T4 GPU — ~$0.52/hr spot
}

variable "acr_name" {
  description = "Azure Container Registry name (globally unique, alphanumeric)"
  type        = string
  default     = "warbleoss"
}

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 3.100"
    }
    azuread = {
      source  = "hashicorp/azuread"
      version = "~> 2.47"
    }
  }

  backend "azurerm" {
    resource_group_name  = "warble-oss-tfstate-rg"
    storage_account_name = "warbleosstate"
    container_name       = "tfstate"
    key                  = "warble-oss/aks.tfstate"
  }
}

provider "azurerm" {
  subscription_id = var.subscription_id
  features {
    resource_group {
      prevent_deletion_if_contains_resources = false
    }
  }
}

# ── RESOURCE GROUP ────────────────────────────────────────────────────────────
resource "azurerm_resource_group" "main" {
  name     = var.resource_group_name
  location = var.location
  tags     = local.tags
}

# ── VIRTUAL NETWORK ───────────────────────────────────────────────────────────
resource "azurerm_virtual_network" "main" {
  name                = "${var.cluster_name}-vnet"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  address_space       = ["10.0.0.0/8"]
  tags                = local.tags
}

resource "azurerm_subnet" "aks" {
  name                 = "aks-subnet"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.240.0.0/16"]
}

resource "azurerm_subnet" "pods" {
  name                 = "pod-subnet"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.241.0.0/16"]

  delegation {
    name = "aks-delegation"
    service_delegation {
      name    = "Microsoft.ContainerService/managedClusters"
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
}

# ── LOG ANALYTICS (container insights) ───────────────────────────────────────
resource "azurerm_log_analytics_workspace" "main" {
  name                = "${var.cluster_name}-logs"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  tags                = local.tags
}

# ── AKS CLUSTER ───────────────────────────────────────────────────────────────
resource "azurerm_kubernetes_cluster" "main" {
  name                = var.cluster_name
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  dns_prefix          = var.cluster_name
  kubernetes_version  = var.kubernetes_version
  sku_tier            = "Standard"

  # Workload Identity (replaces pod-identity — GA since AKS 1.28)
  workload_identity_enabled         = true
  oidc_issuer_enabled               = true
  local_account_disabled            = false

  default_node_pool {
    name                        = "system"
    node_count                  = var.system_node_count
    vm_size                     = var.system_vm_size
    vnet_subnet_id              = azurerm_subnet.aks.id
    pod_subnet_id               = azurerm_subnet.pods.id
    only_critical_addons_enabled = true
    os_disk_size_gb             = 128
    os_disk_type                = "Ephemeral"
    type                        = "VirtualMachineScaleSets"
    zones                       = ["1", "2", "3"]

    upgrade_settings {
      max_surge = "33%"
    }
  }

  identity {
    type = "SystemAssigned"
  }

  network_profile {
    network_plugin      = "azure"
    network_policy      = "azure"
    load_balancer_sku   = "standard"
    outbound_type       = "loadBalancer"
    service_cidr        = "10.0.0.0/16"
    dns_service_ip      = "10.0.0.10"
  }

  oms_agent {
    log_analytics_workspace_id      = azurerm_log_analytics_workspace.main.id
    msi_auth_for_monitoring_enabled = true
  }

  key_vault_secrets_provider {
    secret_rotation_enabled = true
  }

  auto_scaler_profile {
    balance_similar_node_groups  = true
    scale_down_delay_after_add   = "10m"
    scale_down_unneeded          = "10m"
  }

  tags = local.tags
}

# ── USER NODE POOL: general workloads ─────────────────────────────────────────
resource "azurerm_kubernetes_cluster_node_pool" "workload" {
  name                  = "workload"
  kubernetes_cluster_id = azurerm_kubernetes_cluster.main.id
  vm_size               = var.workload_vm_size
  vnet_subnet_id        = azurerm_subnet.aks.id
  pod_subnet_id         = azurerm_subnet.pods.id
  os_disk_type          = "Ephemeral"
  os_disk_size_gb       = 128
  zones                 = ["1", "2", "3"]
  enable_auto_scaling   = true
  min_count             = 2
  max_count             = 10
  node_labels = {
    "warble.io/pool" = "workload"
  }
  tags = local.tags
}

# ── GPU SPOT NODE POOL (NC-series for KServe / Ollama / fine-tuning) ──────────
resource "azurerm_kubernetes_cluster_node_pool" "gpu" {
  name                  = "gpu"
  kubernetes_cluster_id = azurerm_kubernetes_cluster.main.id
  vm_size               = var.gpu_vm_size        # Standard_NC4as_T4_v3
  vnet_subnet_id        = azurerm_subnet.aks.id
  pod_subnet_id         = azurerm_subnet.pods.id
  os_disk_type          = "Managed"
  os_disk_size_gb       = 256
  zones                 = ["1"]
  priority              = "Spot"
  eviction_policy       = "Delete"
  spot_max_price        = -1   # pay up to on-demand price
  enable_auto_scaling   = true
  min_count             = 0    # scale to zero when idle
  max_count             = 4
  node_labels = {
    "warble.io/pool"                         = "gpu"
    "kubernetes.azure.com/scalesetpriority"  = "spot"
  }
  node_taints = [
    "kubernetes.azure.com/scalesetpriority=spot:NoSchedule",
    "nvidia.com/gpu=present:NoSchedule",
  ]
  tags = local.tags
}

# ── CONTAINER REGISTRY ────────────────────────────────────────────────────────
resource "azurerm_container_registry" "main" {
  name                = var.acr_name
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "Premium"
  admin_enabled       = false
  tags                = local.tags
}

# Grant AKS kubelet identity pull access to ACR
resource "azurerm_role_assignment" "acr_pull" {
  principal_id                     = azurerm_kubernetes_cluster.main.kubelet_identity[0].object_id
  role_definition_name             = "AcrPull"
  scope                            = azurerm_container_registry.main.id
  skip_service_principal_aad_check = true
}

locals {
  tags = {
    project     = "warble-oss"
    environment = var.environment
    managed-by  = "opentofu"
  }
}

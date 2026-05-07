terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# ─── Artifact Registry ───────────────────────────────────────────────
resource "google_artifact_registry_repository" "warble" {
  location      = var.region
  repository_id = "warble"
  description   = "warble-oss container images"
  format        = "DOCKER"
}

# ─── GKE (Standard, regional, autoscaling pool) ──────────────────────
resource "google_container_cluster" "warble" {
  name     = var.cluster_name
  location = var.region

  remove_default_node_pool = true
  initial_node_count       = 1
  deletion_protection      = false

  release_channel { channel = "REGULAR" }
  workload_identity_config { workload_pool = "${var.project_id}.svc.id.goog" }
  ip_allocation_policy {}
}

resource "google_container_node_pool" "warble_workloads" {
  name       = "warble-workloads"
  cluster    = google_container_cluster.warble.id
  location   = var.region
  node_count = 1

  autoscaling {
    min_node_count = 0
    max_node_count = 5
  }

  node_config {
    machine_type = var.machine_type
    disk_size_gb = 50
    disk_type    = "pd-standard"
    workload_metadata_config { mode = "GKE_METADATA" }
    oauth_scopes = ["https://www.googleapis.com/auth/cloud-platform"]
  }
}

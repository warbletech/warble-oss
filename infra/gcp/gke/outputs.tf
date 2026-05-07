output "cluster_name"      { value = google_container_cluster.warble.name }
output "cluster_endpoint"  { value = google_container_cluster.warble.endpoint  sensitive = true }
output "cluster_ca_cert"   { value = google_container_cluster.warble.master_auth[0].cluster_ca_certificate  sensitive = true }
output "container_registry" { value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.warble.repository_id}" }
output "kubeconfig_command" {
  value = "gcloud container clusters get-credentials ${google_container_cluster.warble.name} --region ${var.region} --project ${var.project_id}"
}
output "oidc_provider_url"  { value = "https://container.googleapis.com/v1/${google_container_cluster.warble.id}" }

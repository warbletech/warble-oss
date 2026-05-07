output "cluster_name"       { value = module.eks.cluster_name }
output "cluster_endpoint"   { value = module.eks.cluster_endpoint  sensitive = true }
output "cluster_ca_cert"    { value = module.eks.cluster_certificate_authority_data  sensitive = true }
output "container_registry" { value = aws_ecr_repository.warble.repository_url }
output "kubeconfig_command" {
  value = "aws eks update-kubeconfig --region ${var.region} --name ${module.eks.cluster_name}"
}
output "oidc_provider_url"  { value = module.eks.cluster_oidc_issuer_url }

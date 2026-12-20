variable "FRONTEND_TAG" {
  default = "talentpulse-frontend:ci"
}
variable "BACKEND_TAG" {
  default = "talentpulse-backend:ci"
}
variable "AI_TAG" {
  default = "talentpulse-ai:ci"
}

group "default" {
  targets = ["frontend", "backend", "ai"]
}

target "common" {
  platforms = ["linux/amd64"]
}

target "frontend" {
  inherits   = ["common"]
  context    = "frontend"
  contexts   = { deployment = "infra/ec2" }
  tags       = [FRONTEND_TAG]
  cache-from = ["type=gha,scope=ec2-frontend"]
  cache-to   = ["type=gha,scope=ec2-frontend,mode=max"]
}

target "backend" {
  inherits   = ["common"]
  context    = "backend"
  dockerfile = "Dockerfile.demo"
  tags       = [BACKEND_TAG]
  cache-from = ["type=gha,scope=ec2-backend"]
  cache-to   = ["type=gha,scope=ec2-backend,mode=max"]
}

target "ai" {
  inherits   = ["common"]
  context    = "ai-service"
  tags       = [AI_TAG]
  cache-from = ["type=gha,scope=ec2-ai"]
  cache-to   = ["type=gha,scope=ec2-ai,mode=max"]
}

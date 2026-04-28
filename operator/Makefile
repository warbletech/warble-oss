IMG ?= warbleoss.azurecr.io/warble-operator:latest
CONTROLLER_GEN ?= controller-gen

.PHONY: generate manifests build run docker-build docker-push install deploy test fmt vet tidy

generate: ## deepcopy methods
	$(CONTROLLER_GEN) object:headerFile="hack/boilerplate.go.txt" paths="./api/..."

manifests: ## CRDs + RBAC
	$(CONTROLLER_GEN) crd rbac:roleName=warble-operator-role paths="./..." \
		output:crd:artifacts:config=config/crd \
		output:rbac:artifacts:config=config/rbac

tidy:
	go mod tidy

fmt:
	go fmt ./...

vet:
	go vet ./...

test:
	go test ./... -count=1

build:
	go build -o bin/manager ./cmd

run:
	go run ./cmd --leader-elect=false

docker-build:
	docker build -t $(IMG) .

docker-push:
	docker push $(IMG)

install: manifests
	kubectl apply -f config/crd

deploy:
	kubectl apply -f config/rbac/role.yaml
	kubectl apply -f config/manager/manager.yaml

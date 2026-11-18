.PHONY: web build test vet dev clean

BINARY ?= colab-studio

web:
	pnpm --dir web install
	pnpm --dir web build

build:
	go build -trimpath -ldflags="-s -w" -o $(BINARY) ./cmd/colab-studio

vet:
	go vet ./...

test: vet
	go test -v -race ./...

dev:
	go run ./cmd/colab-studio --port 4780

clean:
	rm -f $(BINARY) $(BINARY).exe

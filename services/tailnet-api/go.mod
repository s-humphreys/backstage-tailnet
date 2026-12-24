module github.com/s-humphreys/backstage-tailnet/services/tailnet-api

go 1.27

require (
	github.com/stretchr/testify v1.12.1
	github.com/tailscale/hujson v0.0.0-20261214173757-8cf2fc3ee7af
	golang.org/x/oauth2 v0.38.0
	golang.org/x/sync v0.25.0
	tailscale.com/client/tailscale/v2 v2.13.0
)

require go.yaml.in/yaml/v3 v3.0.5 // indirect

FROM --platform=$BUILDPLATFORM golang:1.27-trixie AS builder
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags='-s -w' -o /tailnet-api .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /tailnet-api /tailnet-api
ENTRYPOINT ["/tailnet-api"]
CMD ["serve"]

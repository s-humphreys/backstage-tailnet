// Command tailnet-api shows what can reach what on a Tailscale network.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"tailscale.com/client/tailscale/v2"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/server"
	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/tailnet"
	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/verify"
)

const usage = `Usage:
  tailnet-api serve [--demo] [--listen :8080]   serve GET /v1/snapshot
  tailnet-api verify                            check the results against Tailscale's policy tests

Both need TS_OAUTH_CLIENT_ID and TS_OAUTH_CLIENT_SECRET, except with --demo.
`

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "tailnet-api:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	if len(args) == 0 {
		return errors.New("no command\n\n" + usage)
	}
	switch args[0] {
	case "serve":
		return serve(ctx, args[1:])
	case "verify":
		return check(ctx)
	}
	return fmt.Errorf("unknown command %q\n\n%s", args[0], usage)
}

func serve(ctx context.Context, args []string) error {
	flags := flag.NewFlagSet("serve", flag.ContinueOnError)
	demo := flags.Bool("demo", false, "serve a made-up tailnet")
	listen := flags.String("listen", ":8080", "address to listen on")
	if err := flags.Parse(args); err != nil {
		return err
	}
	source := tailnet.Demo()
	if !*demo {
		client, err := newClient()
		if err != nil {
			return err
		}
		source = tailnet.New(client)
	}

	srv := &http.Server{
		Addr:              *listen,
		Handler:           server.New(source, time.Minute),
		ReadHeaderTimeout: 5 * time.Second,
	}
	stopped := make(chan error, 1)
	go func() {
		<-ctx.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		stopped <- srv.Shutdown(ctx)
	}()
	slog.Info("listening", "address", *listen, "demo", *demo)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return <-stopped
}

func check(ctx context.Context) error {
	client, err := newClient()
	if err != nil {
		return err
	}
	s, err := tailnet.New(client).Snapshot(ctx)
	if err != nil {
		return err
	}
	tests, skipped := verify.Tests(s)
	accept, deny := 0, 0
	for _, t := range tests {
		accept += len(t.Accept)
		deny += len(t.Deny)
	}
	if len(tests) == 0 {
		return fmt.Errorf("nothing to test (%d pairs can't be tested)", skipped)
	}
	// First, because they can explain a failure.
	for _, w := range s.Warnings {
		fmt.Println("Warning:", w)
	}
	if err := verify.Run(ctx, client, tests); err != nil {
		return err
	}
	fmt.Printf("Tailscale agrees: %d allowed and %d denied. %d pairs can't be tested.\n", accept, deny, skipped)
	return nil
}

func newClient() (*tailscale.Client, error) {
	id, secret := os.Getenv("TS_OAUTH_CLIENT_ID"), os.Getenv("TS_OAUTH_CLIENT_SECRET")
	if id == "" || secret == "" {
		return nil, errors.New("set TS_OAUTH_CLIENT_ID and TS_OAUTH_CLIENT_SECRET, or use serve --demo")
	}
	return tailnet.NewClient(id, secret), nil
}

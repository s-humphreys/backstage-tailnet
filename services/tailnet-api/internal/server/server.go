// Package server serves the snapshot over HTTP.
package server

import (
	"context"
	_ "embed"
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/tailnet"
)

const (
	fetchTimeout = 20 * time.Second
	retryAfter   = 10 * time.Second
	// unreachable is all that callers learn about a failure. The log has the
	// rest.
	unreachable = "Tailscale couldn't be reached"
)

// definition describes the API. A test compares it with the types in model.
//
//go:embed openapi.json
var definition []byte

// New returns the service's handler. It fetches a snapshot at most once per
// ttl, and only when asked for one.
func New(source tailnet.Source, ttl time.Duration) http.Handler {
	c := &cache{source: source, ttl: ttl, lock: make(chan struct{}, 1)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("GET /openapi.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(definition)
	})
	mux.HandleFunc("GET /v1/snapshot", func(w http.ResponseWriter, r *http.Request) {
		if s := c.get(r.Context()); s != nil {
			writeJSON(w, http.StatusOK, s)
			return
		}
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": unreachable})
	})
	return mux
}

type cache struct {
	source tailnet.Source
	ttl    time.Duration

	lock chan struct{} // held while fetching, so that callers share a fetch
	last *model.Snapshot
	next time.Time // when to fetch again
}

// get returns the latest snapshot, or nil if there has never been one.
func (c *cache) get(ctx context.Context) *model.Snapshot {
	c.lock <- struct{}{}
	defer func() { <-c.lock }()
	if time.Now().Before(c.next) {
		return c.last
	}

	s, err := c.fetch(ctx)
	if err != nil {
		slog.Error("fetch snapshot", "error", err)
		c.next = time.Now().Add(retryAfter)
		if c.last != nil {
			stale := *c.last // The old one may still be being written out.
			stale.Stale, stale.Error = true, unreachable
			c.last = &stale
		}
		return c.last
	}
	c.last, c.next = s, time.Now().Add(c.ttl)
	return s
}

// fetch gives up after fetchTimeout, even if the source doesn't.
func (c *cache) fetch(ctx context.Context) (*model.Snapshot, error) {
	// Others may be waiting for this fetch, so it outlives its own caller.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), fetchTimeout)
	defer cancel()
	type result struct {
		snapshot *model.Snapshot
		err      error
	}
	done := make(chan result, 1)
	go func() {
		s, err := c.source.Snapshot(ctx)
		done <- result{s, err}
	}()
	select {
	case r := <-done:
		return r.snapshot, r.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Warn("write response", "error", err)
	}
}

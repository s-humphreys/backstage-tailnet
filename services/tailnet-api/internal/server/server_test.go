package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

type fakeSource struct {
	calls atomic.Int32
	err   error
	delay time.Duration
}

func (f *fakeSource) Snapshot(ctx context.Context) (*model.Snapshot, error) {
	f.calls.Add(1)
	time.Sleep(f.delay)
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if f.err != nil {
		return nil, f.err
	}
	return &model.Snapshot{GeneratedAt: time.Now()}, nil
}

func do(h http.Handler, method, path string) (*httptest.ResponseRecorder, model.Snapshot) {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, path, nil))
	var s model.Snapshot
	_ = json.Unmarshal(rec.Body.Bytes(), &s)
	return rec, s
}

func get(h http.Handler) (*httptest.ResponseRecorder, model.Snapshot) {
	return do(h, http.MethodGet, "/v1/snapshot")
}

func TestCaches(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		src := &fakeSource{}
		h := New(src, time.Minute)
		get(h)
		time.Sleep(59 * time.Second)
		rec, _ := get(h)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "application/json", rec.Header().Get("Content-Type"))
		assert.EqualValues(t, 1, src.calls.Load())
		time.Sleep(2 * time.Second)
		get(h)
		assert.EqualValues(t, 2, src.calls.Load())
	})
}

func TestConcurrentRequestsShareOneFetch(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		src := &fakeSource{delay: time.Second}
		h := New(src, time.Minute)
		var wg sync.WaitGroup
		for range 10 {
			wg.Go(func() {
				rec, _ := get(h)
				assert.Equal(t, http.StatusOK, rec.Code)
			})
		}
		wg.Wait()
		assert.EqualValues(t, 1, src.calls.Load())
	})
}

func TestStale(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		src := &fakeSource{}
		h := New(src, time.Minute)
		_, first := get(h)
		src.err = errors.New("secret detail")
		time.Sleep(61 * time.Second)

		rec, s := get(h)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.True(t, s.Stale)
		assert.True(t, first.GeneratedAt.Equal(s.GeneratedAt))
		assert.Equal(t, "Tailscale couldn't be reached", s.Error)

		get(h)
		assert.EqualValues(t, 2, src.calls.Load(), "a failure isn't retried on every request")

		src.err = nil
		time.Sleep(11 * time.Second)
		_, s = get(h)
		assert.False(t, s.Stale)
		assert.Empty(t, s.Error)
	})
}

func TestNoSnapshot(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		h := New(&fakeSource{err: errors.New("secret detail")}, time.Minute)
		rec, _ := get(h)
		assert.Equal(t, http.StatusBadGateway, rec.Code)
		assert.JSONEq(t, `{"error": "Tailscale couldn't be reached"}`, rec.Body.String())
	})
}

func TestClientLeavingDoesNotFailTheFetch(t *testing.T) {
	h := New(&fakeSource{}, time.Minute)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/snapshot", nil))
	require.Equal(t, http.StatusOK, rec.Code)
}

func TestHealthz(t *testing.T) {
	src := &fakeSource{err: errors.New("down")}
	rec, _ := do(New(src, time.Minute), http.MethodGet, "/healthz")
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Zero(t, src.calls.Load())
}

func TestReadOnly(t *testing.T) {
	rec, _ := do(New(&fakeSource{}, time.Minute), http.MethodPost, "/v1/snapshot")
	assert.Equal(t, http.StatusMethodNotAllowed, rec.Code)
}

// A source that ignores its deadline mustn't keep the last snapshot from anyone.
func TestHangingSourceGoesStale(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		src := &fakeSource{}
		h := New(src, time.Minute)
		get(h)
		src.delay = 10 * time.Minute
		time.Sleep(61 * time.Second)
		start := time.Now()
		rec, s := get(h)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.True(t, s.Stale)
		assert.LessOrEqual(t, time.Since(start), fetchTimeout)
		time.Sleep(src.delay) // Let the abandoned fetch end.
	})
}

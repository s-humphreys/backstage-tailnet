package tailnet

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"tailscale.com/client/tailscale/v2"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

const devicesJSON = `{"devices": [
	{"nodeId": "n1", "authorized": true, "name": "phone.x.ts.net", "hostname": "phone", "addresses": ["100.64.0.1", "fd7a::1"], "user": "alex@example.com",
	 "os": "iOS", "connectedToControl": true, "nodeKey": "nodekey:aaa", "machineKey": "mkey:bbb"},
	{"nodeId": "n2", "name": "phone-1.x.ts.net", "hostname": "phone", "addresses": ["100.64.0.2"], "user": "alex@example.com",
	 "connectedToControl": false, "lastSeen": "2026-12-01T10:00:00Z", "blocksIncomingConnections": true},
	{"nodeId": "n3", "authorized": true, "name": "router.x.ts.net", "hostname": "router", "addresses": ["100.64.0.3"], "user": "alex@example.com", "tags": ["tag:router"],
	 "connectedToControl": true, "enabledRoutes": ["192.168.1.0/24", "0.0.0.0/0", "::/0"]},
	{"nodeId": "n4", "name": "theirs.y.ts.net", "hostname": "theirs", "addresses": ["100.64.0.4"], "user": "pat@example.org", "isExternal": true, "connectedToControl": true},
	{"nodeId": "n5", "authorized": true, "name": "unsigned.x.ts.net", "hostname": "unsigned", "addresses": ["100.64.0.5"], "user": "alex@example.com",
	 "connectedToControl": true, "enabledRoutes": ["192.168.2.0/24", "0.0.0.0/0"], "tailnetLockError": "node key is not signed", "tailnetLockKey": "nlpub:ccc"}
]}`

const policyText = `{
	// Everyone can use the router.
	"acls": [{"action": "accept", "src": ["autogroup:member"], "dst": ["tag:router:22"]}, {"action": "accept", "src": ["autogroup:new"], "dst": ["*:*"]}],
}`

// api is a fake Tailscale API. Paths in fail return a 403.
func api(t *testing.T, fail ...string) *tailscale.Client {
	t.Helper()
	mux := http.NewServeMux()
	serve := func(path, contentType string, body func(*http.Request) string) {
		mux.HandleFunc("GET /api/v2/tailnet/-/"+path, func(w http.ResponseWriter, r *http.Request) {
			for _, f := range fail {
				if f == path {
					w.WriteHeader(http.StatusForbidden)
					_, _ = w.Write([]byte(`{"message": "no access"}`))
					return
				}
			}
			w.Header().Set("Content-Type", contentType)
			_, _ = w.Write([]byte(body(r)))
		})
	}
	serve("devices", "application/json", func(r *http.Request) string {
		assert.Equal(t, "all", r.URL.Query().Get("fields"), "routes are only in the full listing")
		return devicesJSON
	})
	serve("users", "application/json", func(r *http.Request) string {
		if r.URL.Query().Get("type") == "shared" {
			return `{"users": [{"id": "u2", "displayName": "Pat", "loginName": "pat@example.org", "type": "shared", "role": "member"}]}`
		}
		return `{"users": [{"id": "u1", "displayName": "Alex A", "loginName": "alex@example.com", "type": "member", "role": "owner"}]}`
	})
	serve("vip-services", "application/json", func(*http.Request) string {
		return `{"vipServices": [{"name": "svc:films", "addrs": ["100.100.0.1"], "tags": ["tag:web"]}]}`
	})
	serve("acl", "application/hujson", func(*http.Request) string { return policyText })
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	base, err := url.Parse(server.URL)
	require.NoError(t, err)
	return &tailscale.Client{BaseURL: base, APIKey: "test"}
}

func snapshot(t *testing.T) (*model.Snapshot, map[string]model.Node) {
	t.Helper()
	s, err := New(api(t)).Snapshot(context.Background())
	require.NoError(t, err)
	nodes := map[string]model.Node{}
	for _, n := range s.Nodes {
		assert.NotContains(t, nodes, n.ID)
		nodes[n.ID] = n
	}
	return s, nodes
}

func TestSnapshotNodes(t *testing.T) {
	s, nodes := snapshot(t)
	assert.False(t, s.GeneratedAt.IsZero())

	phone, phone1, router := nodes["n1"], nodes["n2"], nodes["n3"]
	assert.Equal(t, "phone", phone.Name)
	assert.Equal(t, "phone.x.ts.net", phone.DNSName)
	assert.Equal(t, "Alex A", phone.Owner)
	assert.Equal(t, "owner", phone.Role)
	assert.True(t, *phone.Online)
	assert.Nil(t, phone.LastSeen)

	assert.False(t, phone.Pending)
	assert.True(t, phone1.Pending, "it isn't approved yet")
	assert.False(t, nodes["n4"].Pending, "approval is up to its own tailnet")
	assert.Equal(t, "phone-1", phone1.Name)
	assert.False(t, *phone1.Online)
	assert.Equal(t, 2026, phone1.LastSeen.Year())
	assert.True(t, phone1.BlocksIncoming)

	assert.False(t, phone.Locked)
	assert.True(t, nodes["n5"].Locked)

	assert.Empty(t, router.Owner, "a tagged device has no owner")
	assert.Empty(t, router.Login)
	assert.Equal(t, []string{"tag:router"}, router.Tags)
}

func TestServiceNode(t *testing.T) {
	_, nodes := snapshot(t)
	svc := nodes["svc:films"]
	assert.Equal(t, model.KindService, svc.Kind)
	assert.Equal(t, "films", svc.Name)
	assert.Equal(t, "films.x.ts.net", svc.DNSName)
	assert.Equal(t, []string{"tag:web"}, svc.Tags)
	assert.Nil(t, svc.Online)
}

func TestSubnetsAndExitNodes(t *testing.T) {
	_, nodes := snapshot(t)
	assert.Equal(t, model.KindSubnet, nodes["192.168.1.0/24"].Kind)
	assert.Equal(t, []string{"n3"}, nodes["192.168.1.0/24"].Via)
	assert.Equal(t, []string{"n3"}, nodes["internet"].Via)
	assert.NotContains(t, nodes, "192.168.2.0/24", "a locked-out device routes nothing")
	assert.NotContains(t, nodes, "0.0.0.0/0")
	assert.NotContains(t, nodes, "::/0")
}

func TestSharing(t *testing.T) {
	_, nodes := snapshot(t)
	assert.True(t, nodes["n4"].External)
	assert.Empty(t, nodes["n4"].Owner)
	assert.Equal(t, model.KindUser, nodes["user:u2"].Kind)
	assert.Equal(t, "Pat", nodes["user:u2"].Name)
}

func TestSnapshotAccess(t *testing.T) {
	s, _ := snapshot(t)
	require.Len(t, s.Edges, 1, "phone-1 isn't approved and unsigned is locked out, so they have no access")
	assert.Equal(t, "n1", s.Edges[0].Src)
	assert.Equal(t, "n3", s.Edges[0].Dst)
	require.Len(t, s.Rules, 2)
	assert.Equal(t, 3, s.Rules[0].Line)
	assert.Len(t, s.Warnings, 1)
}

func TestNoSecretsInJSON(t *testing.T) {
	s, _ := snapshot(t)
	out, err := json.Marshal(s)
	require.NoError(t, err)
	for _, secret := range []string{"nodekey:", "mkey:", "nlpub:", "@example"} {
		assert.NotContains(t, string(out), secret)
	}
	assert.NotContains(t, string(out), ":null")
}

func TestEmptyTailnet(t *testing.T) {
	s, err := build(nil, `{}`)
	require.NoError(t, err)
	out, err := json.Marshal(s)
	require.NoError(t, err)
	assert.Contains(t, string(out), `"nodes":[]`)
	assert.NotContains(t, string(out), ":null")
}

func TestAPIError(t *testing.T) {
	for path, want := range map[string]string{
		"devices": "list devices: ", "users": "list users: ", "vip-services": "list services: ", "acl": "get policy: ",
	} {
		_, err := New(api(t, path)).Snapshot(context.Background())
		assert.ErrorContains(t, err, want)
	}
}

// tokenServer gives out tokens, and hands each request to handle first.
func tokenServer(t *testing.T, handle func(r *http.Request)) *tailscale.Client {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handle(r)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token": "x", "token_type": "Bearer", "expires_in": 3600}`))
	}))
	t.Cleanup(server.Close)
	c := NewClient("id", "secret")
	base, err := url.Parse(server.URL)
	require.NoError(t, err)
	c.BaseURL = base
	return c
}

func TestClientScopes(t *testing.T) {
	var scopes []string
	c := tokenServer(t, func(r *http.Request) {
		if r.URL.Path == "/api/v2/oauth/token" {
			assert.NoError(t, r.ParseForm())
			assert.Equal(t, "id", r.PostForm.Get("client_id"))
			scopes = strings.Fields(r.PostForm.Get("scope"))
		}
	})
	_, _ = c.PolicyFile().Raw(context.Background())
	assert.ElementsMatch(t, []string{
		"devices:core:read", "devices:posture_attributes:read", "devices:routes:read",
		"services:read", "users:read", "policy_file:read",
	}, scopes)
}

func TestHangingTokenRequestTimesOutOnce(t *testing.T) {
	old := tokenTimeout
	tokenTimeout = 100 * time.Millisecond
	t.Cleanup(func() { tokenTimeout = old })
	var calls atomic.Int32
	c := tokenServer(t, func(r *http.Request) {
		calls.Add(1)
		time.Sleep(400 * time.Millisecond)
	})
	start := time.Now()
	_, err := New(c).Snapshot(context.Background())
	assert.Error(t, err)
	assert.Less(t, time.Since(start), 350*time.Millisecond)
	assert.EqualValues(t, 1, calls.Load())
}

func TestDemo(t *testing.T) {
	s, err := Demo().Snapshot(context.Background())
	require.NoError(t, err)
	count := map[model.Kind]int{}
	for _, n := range s.Nodes {
		count[n.Kind]++
	}
	assert.GreaterOrEqual(t, count[model.KindDevice], 8)
	assert.GreaterOrEqual(t, count[model.KindService], 4)
	assert.GreaterOrEqual(t, count[model.KindSubnet], 1)
	assert.NotEmpty(t, s.Edges)
	assert.Len(t, s.Warnings, 1)
}

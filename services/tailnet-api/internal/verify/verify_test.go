package verify

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"tailscale.com/client/tailscale/v2"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

func device(id, ip, login string, tags ...string) model.Node {
	return model.Node{ID: id, Kind: model.KindDevice, Addresses: []string{ip}, Login: login, Tags: tags}
}

func edge(src, dst string, ports ...model.PortRule) model.Edge {
	return model.Edge{Src: src, Dst: dst, Ports: ports}
}

func tcp(ports string) model.PortRule { return model.PortRule{Proto: "tcp", Ports: ports} }

func only(t *testing.T, s *model.Snapshot) tailscale.ACLTest {
	t.Helper()
	tests, _ := Tests(s)
	require.Len(t, tests, 1)
	return tests[0]
}

func base() *model.Snapshot {
	return &model.Snapshot{Nodes: []model.Node{
		device("laptop", "100.64.0.1", "alex@example.com"),
		device("server", "100.64.0.9", "", "tag:a", "tag:b"), // two tags, so never a source
	}}
}

func TestVerifyAccept(t *testing.T) {
	for ports, want := range map[string]string{"22": "22", "*": "443", "80-90": "80"} {
		s := base()
		s.Edges = []model.Edge{edge("laptop", "server", tcp(ports), model.PortRule{Proto: "icmp", Ports: "*"})}
		test := only(t, s)
		assert.Equal(t, "alex@example.com", test.Source)
		assert.Contains(t, test.Accept, "100.64.0.9:"+want)
	}
}

func TestVerifyAcceptsAndDeniesTheSamePair(t *testing.T) {
	s := base()
	s.Edges = []model.Edge{edge("laptop", "server", tcp("22"))}
	test := only(t, s)
	assert.Equal(t, []string{"100.64.0.9:22"}, test.Accept)
	assert.Equal(t, []string{"100.64.0.9:443"}, test.Deny)
}

func TestVerifyDeny(t *testing.T) {
	test := only(t, base())
	assert.Empty(t, test.Accept)
	assert.Equal(t, []string{"100.64.0.9:443"}, test.Deny)
}

func TestVerifyService(t *testing.T) {
	s := base()
	s.Nodes[1] = model.Node{ID: "svc:films", Kind: model.KindService, Addresses: []string{"100.100.0.1", "fd7a::1"}}
	assert.Equal(t, []string{"100.100.0.1:443"}, only(t, s).Deny)

	s.Nodes[1].Addresses = nil
	tests, _ := Tests(s)
	assert.Empty(t, tests)
}

func TestVerifyTagSource(t *testing.T) {
	s := base()
	s.Nodes[0] = device("ci", "100.64.0.1", "", "tag:ci")
	assert.Equal(t, "tag:ci", only(t, s).Source)
}

func TestVerifySkips(t *testing.T) {
	conditional := tcp("22")
	conditional.Conditional = true
	external := device("theirs", "100.64.0.9", "")
	external.External = true
	blocked := device("blocked", "100.64.0.9", "", "tag:a", "tag:b")
	blocked.BlocksIncoming = true
	for name, change := range map[string]func(*model.Snapshot){
		"conditional":     func(s *model.Snapshot) { s.Edges = []model.Edge{edge("laptop", "server", conditional)} },
		"shared-in":       func(s *model.Snapshot) { s.Nodes[1] = external },
		"blocks incoming": func(s *model.Snapshot) { s.Nodes[1] = blocked },
		"subnet": func(s *model.Snapshot) {
			s.Nodes[1] = model.Node{ID: "10.0.0.0/8", Kind: model.KindSubnet, Addresses: []string{"10.0.0.0/8"}}
		},
		"shared user": func(s *model.Snapshot) {
			s.Nodes[0] = model.Node{ID: "user:1", Kind: model.KindUser, Login: "pat@example.org"}
		},
		"own device": func(s *model.Snapshot) { s.Nodes[1] = device("phone", "100.64.0.2", "alex@example.com") },
	} {
		t.Run(name, func(t *testing.T) {
			s := base()
			change(s)
			tests, skipped := Tests(s)
			assert.Empty(t, tests)
			assert.Positive(t, skipped)
		})
	}
}

// A policy test names a user, so it can't check a rule for one device of theirs.
func TestVerifySkipsWhenDevicesDiffer(t *testing.T) {
	s := base()
	s.Nodes = append(s.Nodes, device("phone", "100.64.0.2", "alex@example.com"))
	s.Edges = []model.Edge{edge("laptop", "server", tcp("443"))}
	tests, _ := Tests(s)
	assert.Empty(t, tests)
}

func TestVerifyPrefersIPv4(t *testing.T) {
	s := base()
	s.Nodes[1].Addresses = []string{"fd7a::9", "100.64.0.9"}
	assert.Equal(t, []string{"100.64.0.9:443"}, only(t, s).Deny)
	s.Nodes[1].Addresses = []string{"fd7a::9"}
	assert.Equal(t, []string{"[fd7a::9]:443"}, only(t, s).Deny)
}

func TestVerifySkipsPending(t *testing.T) {
	s := base()
	s.Nodes[1].Pending = true
	tests, _ := Tests(s)
	assert.Empty(t, tests)
}

// Tailscale's policy tests know nothing of Tailnet Lock.
func TestVerifySkipsLocked(t *testing.T) {
	for i := range 2 {
		s := base()
		s.Nodes[i].Locked = true
		tests, _ := Tests(s)
		assert.Empty(t, tests)
	}
}

// A policy test names a user, whom a rule for their device's address doesn't
// cover, even if it's their only device.
func TestVerifySkipsSourcesAllowedByAddress(t *testing.T) {
	s := base()
	rule := tcp("22")
	rule.SrcByAddress = true
	s.Edges = []model.Edge{edge("laptop", "server", rule)}
	tests, skipped := Tests(s)
	assert.Empty(t, tests)
	assert.Positive(t, skipped)
}

func TestRun(t *testing.T) {
	var body, contentType string
	status, response := http.StatusOK, ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "POST /api/v2/tailnet/-/acl/validate", r.Method+" "+r.URL.Path)
		b, _ := io.ReadAll(r.Body)
		body, contentType = string(b), r.Header.Get("Content-Type")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(response))
	}))
	defer server.Close()
	base, err := url.Parse(server.URL)
	require.NoError(t, err)
	client := &tailscale.Client{BaseURL: base, APIKey: "test"}
	tests := []tailscale.ACLTest{{Source: "tag:a", Accept: []string{"100.64.0.9:22"}}}

	require.NoError(t, Run(t.Context(), client, tests))
	assert.JSONEq(t, `[{"src": "tag:a", "accept": ["100.64.0.9:22"]}]`, body)
	assert.Equal(t, "application/json", contentType)

	response = `{"message": "test(s) failed", "data": [{"user": "tag:a", "errors": ["want: Accept, got: Drop"]}]}`
	err = Run(t.Context(), client, tests)
	assert.ErrorContains(t, err, "want: Accept, got: Drop")

	status, response = http.StatusForbidden, `{"message": "no access"}`
	err = Run(t.Context(), client, tests)
	assert.ErrorContains(t, err, "no access")
}

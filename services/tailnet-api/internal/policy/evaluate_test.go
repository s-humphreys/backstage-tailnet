package policy

import (
	"testing"

	"github.com/stretchr/testify/assert"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

const subnet = "192.168.1.0/24"

func fixture() []model.Node {
	device := func(id, ip string) model.Node {
		return model.Node{ID: id, Kind: model.KindDevice, Name: id, Addresses: []string{ip}}
	}
	laptop, phone := device("laptop", "100.64.0.1"), device("phone", "100.64.0.2")
	laptop.Login, laptop.Role = "alex@example.com", "owner"
	phone.Login, phone.Role = "alex@example.com", "owner"
	ingress := device("ingress", "100.64.0.3")
	ingress.Tags = []string{"tag:k8s"}
	external := device("friend-pc", "100.64.0.4")
	external.External, external.Login = true, "pat@example.org"
	return []model.Node{
		laptop, phone, ingress, external,
		{ID: "svc:films", Kind: model.KindService, Name: "films", Addresses: []string{"100.100.0.1"}, Tags: []string{"tag:web"}},
		{ID: subnet, Kind: model.KindSubnet, Name: subnet, Addresses: []string{subnet}, Via: []string{"ingress"}},
		{ID: model.InternetID, Kind: model.KindInternet, Name: "Internet"},
		{ID: "user:pat", Kind: model.KindUser, Name: "Pat", Login: "pat@example.org"},
	}
}

func evaluate(t *testing.T, text string) (map[string]model.Edge, []string) {
	t.Helper()
	return evaluateNodes(t, text, fixture())
}

func evaluateNodes(t *testing.T, text string, nodes []model.Node) (map[string]model.Edge, []string) {
	t.Helper()
	edges, warnings := Evaluate(mustParse(t, text), nodes)
	byPair := map[string]model.Edge{}
	for _, e := range edges {
		key := e.Src + ">" + e.Dst
		assert.NotContains(t, byPair, key, "one edge per pair")
		assert.NotEqual(t, e.Src, e.Dst)
		byPair[key] = e
	}
	return byPair, warnings
}

func pairs(edges map[string]model.Edge) []string {
	out := []string{}
	for k := range edges {
		out = append(out, k)
	}
	return out
}

func grant(src, dst string) string {
	return `{"grants": [{"src": ["` + src + `"], "dst": ["` + dst + `"], "ip": ["443"]}]}`
}

func TestAllowAll(t *testing.T) {
	edges, warnings := evaluate(t, `{}`)
	assert.Empty(t, warnings)
	for _, dst := range []string{"phone", "ingress", "svc:films", subnet} {
		assert.Contains(t, edges, "laptop>"+dst)
	}
	assert.NotContains(t, edges, "laptop>internet")
}

func TestOrder(t *testing.T) {
	edges, _ := Evaluate(mustParse(t, `{}`), fixture())
	for i := 1; i < len(edges); i++ {
		a, b := edges[i-1], edges[i]
		assert.True(t, a.Src < b.Src || a.Src == b.Src && a.Dst < b.Dst)
	}
}

func TestTagToService(t *testing.T) {
	for dst, want := range map[string]bool{
		"svc:films": true, "tag:web": true, "100.100.0.1": true, "tag:k8s": false,
	} {
		edges, warnings := evaluate(t, grant("alex@example.com", dst))
		_, got := edges["laptop>svc:films"]
		assert.Equal(t, want, got, dst)
		assert.Empty(t, warnings)
	}
}

func TestSelf(t *testing.T) {
	edges, _ := evaluate(t, grant("autogroup:member", "autogroup:self"))
	assert.ElementsMatch(t, []string{"laptop>phone", "phone>laptop"}, pairs(edges))
}

func TestSelfFromTagged(t *testing.T) {
	edges, _ := evaluate(t, grant("autogroup:tagged", "autogroup:self"))
	assert.Empty(t, edges)
}

func TestSelectors(t *testing.T) {
	both := []string{"laptop>ingress", "phone>ingress"}
	for src, want := range map[string][]string{
		"alex@example.com":        both,
		"ALEX@example.com":        both,
		"user:*@example.com":      both,
		"group:family":            both,
		"autogroup:owner":         both,
		"autogroup:admin":         {},
		"autogroup:member":        both,
		"laptop-host":             {"laptop>ingress"},
		"100.64.0.1":              {"laptop>ingress"},
		"100.64.0.0/30":           both,
		"192.168.1.7":             {subnet + ">ingress"},
		"nobody@example.com":      {},
		"autogroup:billing-admin": {},
	} {
		t.Run(src, func(t *testing.T) {
			edges, warnings := evaluate(t, `{
				"groups": {"group:family": ["alex@example.com"]},
				"hosts": {"laptop-host": "100.64.0.1"},
				"acls": [{"action": "accept", "src": ["`+src+`"], "dst": ["tag:k8s:22"]}]}`)
			assert.ElementsMatch(t, want, pairs(edges))
			assert.Empty(t, warnings)
		})
	}
}

func TestInternet(t *testing.T) {
	edges, _ := evaluate(t, grant("autogroup:member", "autogroup:internet"))
	assert.ElementsMatch(t, []string{"laptop>internet", "phone>internet"}, pairs(edges))
}

func TestSharedInDeviceIsOnlyADestination(t *testing.T) {
	edges, _ := evaluate(t, `{}`)
	for _, e := range edges {
		assert.NotEqual(t, "friend-pc", e.Src)
	}
	for _, p := range edges["laptop>friend-pc"].Ports {
		assert.True(t, p.Conditional, "its owner's rules apply too")
	}
	assert.Contains(t, edges, "laptop>friend-pc")
	edges, _ = evaluate(t, grant("tag:k8s", "autogroup:member"))
	assert.NotContains(t, edges, "ingress>friend-pc")
}

func TestSharedUser(t *testing.T) {
	for _, src := range []string{"*", "autogroup:shared", "pat@example.org", "autogroup:danger-all"} {
		edges, _ := evaluate(t, grant(src, "*"))
		for _, p := range edges["user:pat>ingress"].Ports {
			assert.True(t, p.Conditional, "only if the device is shared with them")
		}
		assert.Contains(t, edges, "user:pat>ingress", src)
		assert.NotContains(t, edges, "user:pat>svc:films")
		assert.NotContains(t, edges, "user:pat>"+subnet)
		assert.NotContains(t, edges, "user:pat>friend-pc")
		assert.NotContains(t, edges, "laptop>user:pat")
	}
	edges, _ := evaluate(t, grant("autogroup:member", "*"))
	assert.NotContains(t, edges, "user:pat>ingress")
}

func TestUnionOfRules(t *testing.T) {
	edges, _ := evaluate(t, `{
		"acls": [{"action": "accept", "proto": "tcp", "src": ["autogroup:member"], "dst": ["tag:k8s:22"]}],
		"grants": [{"src": ["100.64.0.1", "autogroup:member"], "dst": ["tag:k8s", "100.64.0.3"], "ip": ["tcp:443"]}]}`)
	assert.Equal(t, []model.PortRule{
		{Proto: "tcp", Ports: "22", RuleID: "acls[0]"},
		{Proto: "icmp", Ports: "*", RuleID: "acls[0]"},
		{Proto: "tcp", Ports: "443", RuleID: "grants[0]"},
		{Proto: "icmp", Ports: "*", RuleID: "grants[0]"},
	}, edges["laptop>ingress"].Ports)
}

func TestNestedIPSet(t *testing.T) {
	edges, warnings := evaluate(t, `{
		"ipsets": {"ipset:a": ["ipset:b"], "ipset:b": ["100.64.0.3", "ipset:a"]},
		"grants": [{"src": ["100.64.0.1"], "dst": ["ipset:a"], "ip": ["443"]}]}`)
	assert.Equal(t, []string{"laptop>ingress"}, pairs(edges))
	assert.Empty(t, warnings)
}

func TestIPSetRemoveWarns(t *testing.T) {
	_, warnings := evaluate(t, `{
		"ipsets": {"ipset:a": ["100.64.0.0/24", "remove 100.64.0.3"]},
		"grants": [{"src": ["*"], "dst": ["ipset:a"], "ip": ["443"]}]}`)
	assert.Equal(t, []string{`grants[0] (line 3): "remove 100.64.0.3" isn't supported, so its access may be wrong`}, warnings)
}

func TestBlocksIncoming(t *testing.T) {
	nodes := fixture()
	nodes[1].BlocksIncoming = true
	edges, _ := evaluateNodes(t, `{}`, nodes)
	for _, e := range edges {
		assert.NotEqual(t, "phone", e.Dst)
	}
	assert.Contains(t, edges, "phone>laptop")
}

func TestUnknownSelector(t *testing.T) {
	for _, sel := range []string{"autogroup:new", "group:missing", "some-host"} {
		edges, warnings := evaluate(t, `{"acls": [{"action": "accept", "src": ["`+sel+`", "`+sel+`"], "dst": ["tag:k8s:22"]}]}`)
		assert.Empty(t, edges)
		assert.Equal(t, []string{`acls[0] (line 1): "` + sel + `" isn't supported, so its access may be wrong`}, warnings)
	}
}

func TestOnlyDevicesSubnetsAndUsersAreSources(t *testing.T) {
	edges, _ := evaluate(t, `{}`)
	for _, e := range edges {
		assert.NotContains(t, []string{"svc:films", model.InternetID}, e.Src)
	}
	assert.Contains(t, edges, subnet+">laptop")
}

func TestAppOnlyGrant(t *testing.T) {
	edges, warnings := evaluate(t, `{"grants": [{"src": ["*"], "dst": ["*"], "app": {"example.com/cap": [{}]}}]}`)
	assert.Empty(t, edges)
	assert.Empty(t, warnings)
}

func TestConditional(t *testing.T) {
	edges, _ := evaluate(t, `{"grants": [{"src": ["100.64.0.1"], "dst": ["tag:k8s"], "ip": ["tcp:1"], "srcPosture": ["posture:x"]}]}`)
	assert.Contains(t, edges["laptop>ingress"].Ports, model.PortRule{Proto: "tcp", Ports: "1", RuleID: "grants[0]", Conditional: true, SrcByAddress: true})
}

// A rule for one address behind a subnet router isn't access to the subnet.
func TestPartOfASubnet(t *testing.T) {
	policy := func(src, dst string) string {
		return `{"hosts": {"printer": "192.168.1.5"}, "ipsets": {"ipset:a": ["192.168.1.6", "192.168.1.7"]},
			"acls": [{"action": "accept", "proto": "tcp", "src": ["` + src + `"], "dst": ["` + dst + `:22"]}]}`
	}
	tcp := func(ports []model.PortRule) (out []model.PortRule) {
		for _, p := range ports {
			if p.Proto == "tcp" {
				p.Proto, p.Ports, p.RuleID = "", "", ""
				p.SrcByAddress = false // Has its own test.
				out = append(out, p)
			}
		}
		return out
	}
	for dst, want := range map[string][]model.PortRule{
		"printer":        {{OnlyDst: "192.168.1.5"}},
		"192.168.1.0/28": {{OnlyDst: "192.168.1.0/28"}},
		"ipset:a":        {{OnlyDst: "192.168.1.6"}, {OnlyDst: "192.168.1.7"}},
		subnet:           {{}},
		"192.168.0.0/16": {{}},
	} {
		edges, _ := evaluate(t, policy("100.64.0.1", dst))
		assert.Equal(t, want, tcp(edges["laptop>"+subnet].Ports), dst)
	}
	edges, _ := evaluate(t, policy("printer", "100.64.0.1"))
	assert.Equal(t, []model.PortRule{{OnlySrc: "192.168.1.5"}}, tcp(edges[subnet+">laptop"].Ports))
}

func TestPendingDevice(t *testing.T) {
	nodes := fixture()
	nodes[1].Pending = true
	edges, _ := evaluateNodes(t, `{}`, nodes)
	for _, e := range edges {
		assert.NotContains(t, []string{e.Src, e.Dst}, "phone")
	}
}

func TestGroupInItself(t *testing.T) {
	edges, _ := evaluate(t, `{"groups": {"group:a": ["group:a", "alex@example.com"]}, "acls": [{"action": "accept", "src": ["group:a"], "dst": ["tag:k8s:22"]}]}`)
	assert.Contains(t, edges, "laptop>ingress")
}

func TestParserWarningsAreReturned(t *testing.T) {
	_, warnings := evaluate(t, `{"acls": [{"src": ["autogroup:new"], "dst": ["x", "tag:k8s:22"]}]}`)
	assert.Len(t, warnings, 2)
}

func TestLockedDevice(t *testing.T) {
	nodes := fixture()
	nodes[1].Locked = true
	edges, _ := evaluateNodes(t, `{}`, nodes)
	assert.Contains(t, edges, "laptop>ingress")
	for _, e := range edges {
		assert.NotContains(t, []string{e.Src, e.Dst}, "phone")
	}
}

func TestSourceByAddress(t *testing.T) {
	for src, want := range map[string]bool{
		`"100.64.0.1"`:                     true,
		`"laptop-host"`:                    true,
		`"ipset:a"`:                        true,
		`"alex@example.com"`:               false,
		`"*"`:                              false,
		`"100.64.0.1", "alex@example.com"`: false,
		`"alex@example.com", "100.64.0.1"`: false,
	} {
		edges, _ := evaluate(t, `{
			"hosts": {"laptop-host": "100.64.0.1"},
			"ipsets": {"ipset:a": ["100.64.0.1"]},
			"grants": [{"src": [`+src+`], "dst": ["tag:k8s"], "ip": ["tcp:443"]}]}`)
		ports := edges["laptop>ingress"].Ports
		assert.NotEmpty(t, ports, src)
		for _, p := range ports {
			assert.Equal(t, want, p.SrcByAddress, src)
		}
	}
}

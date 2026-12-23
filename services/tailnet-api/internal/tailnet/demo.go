package tailnet

import (
	"context"
	"fmt"
	"time"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

const demoPolicy = `{
  // A made-up tailnet, for trying the page without Tailscale.
  "groups": {
    "group:family": ["alex@example.com", "robin@example.com"],
  },
  "acls": [
    // Everyone reaches their own devices.
    {"action": "accept", "src": ["autogroup:member"], "dst": ["autogroup:self:*"]},

    // The family can watch films and plan meals.
    {"action": "accept", "proto": "tcp", "src": ["group:family"], "dst": ["tag:web:443"]},

    // Alex looks after the servers.
    {
      "action": "accept",
      "src":    ["alex@example.com"],
      "dst":    ["tag:server:22,80,443", "192.168.10.0/24:*"],
    },
  ],
  "grants": [
    {"src": ["tag:server"], "dst": ["tag:database"], "ip": ["tcp:5432"]},
    {"src": ["tag:monitoring"], "dst": ["tag:server", "tag:database"], "ip": ["tcp:9100"]},
    {"src": ["autogroup:member"], "dst": ["autogroup:internet"], "ip": ["*"]},
    {"src": ["autogroup:shared"], "dst": ["tag:database"], "ip": ["tcp:5432"]},
    {"src": ["group:family"], "dst": ["tag:nas"], "ip": ["tcp:445"], "srcPosture": ["posture:trusted"]},
    {"src": ["group:family"], "dst": ["100.64.0.12"], "ip": ["tcp:443"]},
    {"src": ["autogroup:future"], "dst": ["tag:web"], "ip": ["tcp:443"]},
  ],
}`

// Demo returns a source with a made-up tailnet.
func Demo() Source { return demoSource{} }

type demoSource struct{}

func (demoSource) Snapshot(context.Context) (*model.Snapshot, error) {
	yes, no := true, false
	seen := time.Now().Add(-26 * time.Hour).UTC().Truncate(time.Second)
	var nodes []model.Node
	device := func(name, os, owner, tag string, online bool) {
		n := model.Node{
			ID: "demo-" + name, Kind: model.KindDevice, Name: name, DNSName: name + ".demo.ts.net", OS: os,
			Addresses: []string{fmt.Sprintf("100.64.0.%d", len(nodes)+1)}, Online: &yes,
		}
		if tag != "" {
			n.Tags = []string{tag}
		} else {
			n.Owner, n.Login, n.Role = owner, owner+"@example.com", "member"
		}
		if !online {
			n.Online, n.LastSeen = &no, &seen
		}
		nodes = append(nodes, n)
	}
	device("alex-laptop", "macOS", "alex", "", true)
	device("alex-phone", "iOS", "alex", "", true)
	device("alex-desktop", "linux", "alex", "", false)
	device("robin-laptop", "windows", "robin", "", true)
	device("robin-tablet", "android", "robin", "", false)
	device("server-1", "linux", "", "tag:server", true)
	device("server-2", "linux", "", "tag:server", true)
	device("postgres", "linux", "", "tag:database", true)
	device("prometheus", "linux", "", "tag:monitoring", true)
	device("nas", "linux", "", "tag:nas", true)
	device("robin-old-phone", "android", "robin", "", true)
	nodes[len(nodes)-1].Locked = true
	device("jo-photos", "linux", "", "", true)
	theirs := &nodes[len(nodes)-1]
	theirs.External, theirs.DNSName = true, "jo-photos.other.ts.net"

	for i, name := range []string{"films", "recipes", "photos", "wiki", "music"} {
		nodes = append(nodes, model.Node{
			ID: "svc:" + name, Kind: model.KindService, Name: name, DNSName: name + ".demo.ts.net",
			Addresses: []string{fmt.Sprintf("100.100.0.%d", i+1)}, Tags: []string{"tag:web"},
		})
	}
	nodes = append(nodes,
		model.Node{ID: "192.168.10.0/24", Kind: model.KindSubnet, Name: "192.168.10.0/24", Addresses: []string{"192.168.10.0/24"}, Via: []string{"demo-server-1"}},
		model.Node{ID: model.InternetID, Kind: model.KindInternet, Name: "Internet", Via: []string{"demo-server-2"}},
		model.Node{ID: "user:demo-jo", Kind: model.KindUser, Name: "Jo", Login: "jo@example.org"},
	)
	return build(nodes, demoPolicy)
}

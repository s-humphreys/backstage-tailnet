// Package tailnet builds a snapshot of a tailnet.
package tailnet

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/clientcredentials"
	"golang.org/x/sync/errgroup"
	"tailscale.com/client/tailscale/v2"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/policy"
)

// Source makes snapshots of a tailnet.
type Source interface {
	Snapshot(ctx context.Context) (*model.Snapshot, error)
}

// NewClient returns an API client for an OAuth client with read-only scopes.
func NewClient(id, secret string) *tailscale.Client {
	return &tailscale.Client{
		UserAgent: "tailnet-api",
		HTTP:      &http.Client{Timeout: 15 * time.Second},
		Auth: &oauthClient{
			ClientID:     id,
			ClientSecret: secret,
			AuthStyle:    oauth2.AuthStyleInParams,
			Scopes: []string{
				"devices:core:read",
				"devices:posture_attributes:read", // policy_file:read needs it
				"devices:routes:read",
				"services:read",
				"users:read",
				"policy_file:read",
			},
		},
	}
}

// tokenTimeout is a variable for tests.
var tokenTimeout = 10 * time.Second

// oauthClient is tailscale.OAuth with a time limit on getting a token, which
// that one doesn't have.
type oauthClient clientcredentials.Config

func (o *oauthClient) HTTPClient(orig *http.Client, baseURL string) *http.Client {
	config := clientcredentials.Config(*o)
	config.TokenURL = baseURL + "/api/v2/oauth/token"
	ctx := context.WithValue(context.Background(), oauth2.HTTPClient, &http.Client{Timeout: tokenTimeout})
	client := *orig
	client.Transport = &oauth2.Transport{Base: orig.Transport, Source: config.TokenSource(ctx)}
	return &client
}

// New returns a source that reads the Tailscale API.
func New(c *tailscale.Client) Source { return &apiSource{c} }

type apiSource struct{ client *tailscale.Client }

func (s *apiSource) Snapshot(ctx context.Context) (*model.Snapshot, error) {
	var (
		members, shared []tailscale.User
		services        []tailscale.Service
		acl             *tailscale.RawACL
	)
	// On its own first, so that the rest don't each wait for a token when
	// Tailscale is down.
	devices, err := s.client.Devices().List(ctx, tailscale.WithFields(tailscale.IncludeFieldsAll))
	if err != nil {
		return nil, fmt.Errorf("list devices: %w", err)
	}

	g, ctx := errgroup.WithContext(ctx)
	fetch := func(what string, f func() error) {
		g.Go(func() error {
			if err := f(); err != nil {
				return fmt.Errorf("%s: %w", what, err)
			}
			return nil
		})
	}
	listUsers := func(into *[]tailscale.User, kind tailscale.UserType) func() error {
		return func() (err error) {
			*into, err = s.client.Users().List(ctx, &kind, nil)
			return err
		}
	}
	fetch("list users", listUsers(&members, tailscale.UserTypeMember))
	fetch("list users", listUsers(&shared, tailscale.UserTypeShared))
	fetch("list services", func() (err error) {
		services, err = s.client.Services().List(ctx)
		return err
	})
	fetch("get policy", func() (err error) {
		acl, err = s.client.PolicyFile().Raw(ctx)
		return err
	})
	if err := g.Wait(); err != nil {
		return nil, err
	}

	nodes := deviceNodes(devices, members)
	nodes = append(nodes, serviceNodes(services, magicDNSSuffix(devices))...)
	nodes = append(nodes, routeNodes(devices)...)
	for _, u := range shared {
		nodes = append(nodes, model.Node{ID: "user:" + u.ID, Kind: model.KindUser, Name: u.DisplayName, Login: u.LoginName})
	}
	return build(nodes, acl.HuJSON)
}

// build evaluates a policy against the nodes.
func build(nodes []model.Node, policyText string) (*model.Snapshot, error) {
	p, err := policy.Parse(policyText)
	if err != nil {
		return nil, err
	}
	// So that they're [] in JSON, not null.
	nodes = append([]model.Node{}, nodes...)
	for i := range nodes {
		nodes[i].Addresses = append([]string{}, nodes[i].Addresses...)
		nodes[i].Tags = append([]string{}, nodes[i].Tags...)
	}
	edges, warnings := policy.Evaluate(p, nodes)
	rules := make([]model.Rule, 0, len(p.Rules))
	for _, r := range p.Rules {
		rules = append(rules, r.Rule)
	}
	return &model.Snapshot{
		GeneratedAt: time.Now().UTC(),
		Nodes:       nodes,
		Edges:       edges,
		Rules:       rules,
		Warnings:    warnings,
	}, nil
}

func deviceNodes(devices []tailscale.Device, users []tailscale.User) []model.Node {
	byLogin := map[string]tailscale.User{}
	for _, u := range users {
		byLogin[u.LoginName] = u
	}
	var nodes []model.Node
	for _, d := range devices {
		dnsName := strings.TrimSuffix(d.Name, ".")
		n := model.Node{
			ID:             d.NodeID,
			Kind:           model.KindDevice,
			Name:           firstLabel(dnsName),
			DNSName:        dnsName,
			Addresses:      d.Addresses,
			Tags:           d.Tags,
			OS:             d.OS,
			Online:         &d.ConnectedToControl,
			External:       d.IsExternal,
			Pending:        !d.Authorized && !d.IsExternal,
			Locked:         d.TailnetLockError != "",
			BlocksIncoming: d.BlocksIncomingConnections,
		}
		if d.LastSeen != nil {
			n.LastSeen = &d.LastSeen.Time
		}
		// A tagged device belongs to its tags. The API still names the user
		// who added it.
		if len(d.Tags) == 0 {
			user := byLogin[d.User]
			n.Login, n.Owner, n.Role = d.User, user.DisplayName, string(user.Role)
		}
		nodes = append(nodes, n)
	}
	return nodes
}

func serviceNodes(services []tailscale.Service, suffix string) []model.Node {
	var nodes []model.Node
	for _, s := range services {
		name := strings.TrimPrefix(s.Name, "svc:")
		n := model.Node{ID: s.Name, Kind: model.KindService, Name: name, Addresses: s.Addrs, Tags: s.Tags}
		if suffix != "" {
			n.DNSName = name + "." + suffix
		}
		nodes = append(nodes, n)
	}
	return nodes
}

// routeNodes returns the subnets and the internet, as far as devices in the
// tailnet route to them. One without access can't.
func routeNodes(devices []tailscale.Device) []model.Node {
	via := map[string][]string{}
	for _, d := range devices {
		if d.IsExternal || !d.Authorized || d.TailnetLockError != "" {
			continue
		}
		for _, route := range d.EnabledRoutes {
			id := route
			if route == "0.0.0.0/0" || route == "::/0" {
				id = model.InternetID
			}
			if !slices.Contains(via[id], d.NodeID) {
				via[id] = append(via[id], d.NodeID)
			}
		}
	}
	var nodes []model.Node
	for id, devices := range via {
		n := model.Node{ID: id, Kind: model.KindSubnet, Name: id, Addresses: []string{id}, Via: devices}
		if id == model.InternetID {
			n.Kind, n.Name, n.Addresses = model.KindInternet, "Internet", nil
		}
		nodes = append(nodes, n)
	}
	slices.SortFunc(nodes, func(a, b model.Node) int { return strings.Compare(a.ID, b.ID) })
	return nodes
}

// magicDNSSuffix is the tailnet's domain, such as "example.ts.net".
func magicDNSSuffix(devices []tailscale.Device) string {
	for _, d := range devices {
		if _, suffix, ok := strings.Cut(strings.TrimSuffix(d.Name, "."), "."); ok && !d.IsExternal {
			return suffix
		}
	}
	return ""
}

func firstLabel(name string) string {
	label, _, _ := strings.Cut(name, ".")
	return label
}

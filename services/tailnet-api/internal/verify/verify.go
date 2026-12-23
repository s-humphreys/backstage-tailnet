// Package verify checks computed access against Tailscale's own policy tests.
package verify

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"tailscale.com/client/tailscale/v2"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

// anyPort is the port to test where a rule opens all of them, or none.
const anyPort = 443

// Tests turns a snapshot's access into policy tests. It also returns how many
// source and destination pairs it had to leave out, because a policy test
// can't express them.
//
// A test's source is a user or a tag, not a device. So access is only tested
// where all the devices of that user or tag agree on it, and not where a rule
// names a device by its address.
func Tests(s *model.Snapshot) (tests []tailscale.ACLTest, skipped int) {
	edges := map[[2]string][]model.PortRule{}
	for _, e := range s.Edges {
		edges[[2]string{e.Src, e.Dst}] = e.Ports
	}

	var identities []string
	devices := map[string][]model.Node{}
	for _, n := range s.Nodes {
		id := identity(n)
		if id == "" {
			skipped += len(s.Nodes) - 1
			continue
		}
		if devices[id] == nil {
			identities = append(identities, id)
		}
		devices[id] = append(devices[id], n)
	}

	for _, id := range identities {
		test := tailscale.ACLTest{Source: id}
		for _, dst := range s.Nodes {
			host := testHost(dst)
			if host == "" || identity(dst) == id {
				skipped++
				continue
			}
			var access [][]model.PortRule
			for _, src := range devices[id] {
				access = append(access, edges[[2]string{src.ID, dst.ID}])
			}
			accept, deny, ok := compare(access)
			if !ok {
				skipped++
				continue
			}
			for _, port := range accept {
				test.Accept = append(test.Accept, host+":"+strconv.Itoa(port))
			}
			for _, port := range deny {
				test.Deny = append(test.Deny, host+":"+strconv.Itoa(port))
			}
		}
		if len(test.Accept)+len(test.Deny) > 0 {
			tests = append(tests, test)
		}
	}
	return tests, skipped
}

// Run runs policy tests against the tailnet's current policy, which changes
// nothing. The error has Tailscale's reasons.
func Run(ctx context.Context, client *tailscale.Client, tests []tailscale.ACLTest) error {
	if err := client.PolicyFile().Validate(ctx, tests); err != nil {
		return fmt.Errorf("Tailscale didn't pass the policy tests: %w", err)
	}
	return nil
}

// identity is what a policy test calls a source, or "" if it can't.
func identity(n model.Node) string {
	switch {
	case n.Kind != model.KindDevice || n.External || n.Pending || n.Locked:
		return ""
	case len(n.Tags) == 1:
		return n.Tags[0]
	case len(n.Tags) == 0:
		return n.Login
	}
	return ""
}

// testHost is what a policy test calls a destination, or "" if it can't.
func testHost(n model.Node) string {
	switch {
	case len(n.Addresses) == 0:
		return ""
	case n.Kind == model.KindService:
		// By address, not as "svc:name": Tailscale fails that form where the
		// access comes from the service's tag, although the access works.
	case n.Kind == model.KindDevice && !n.External && !n.Pending && !n.Locked && !n.BlocksIncoming:
	default:
		return ""
	}
	for _, a := range n.Addresses {
		if !strings.Contains(a, ":") {
			return a
		}
	}
	return "[" + n.Addresses[0] + "]"
}

// compare returns the ports to test, given what each device can reach. It
// isn't ok if the devices differ, or the access is conditional or given to a
// device's address.
func compare(access [][]model.PortRule) (accept, deny []int, ok bool) {
	ports := []int{anyPort}
	for _, rules := range access {
		for _, r := range rules {
			if r.Conditional || r.SrcByAddress {
				return nil, nil, false
			}
			if port, isPort := firstPort(r); isPort && !slices.Contains(ports, port) {
				ports = append(ports, port)
			}
		}
	}
	for _, port := range ports {
		allowed := 0
		for _, rules := range access {
			if slices.ContainsFunc(rules, func(r model.PortRule) bool { return opens(r, port) }) {
				allowed++
			}
		}
		switch allowed {
		case len(access):
			accept = append(accept, port)
		case 0:
			deny = append(deny, port)
		default:
			return nil, nil, false
		}
	}
	return accept, deny, true
}

func opens(r model.PortRule, port int) bool {
	low, high, ok := portRange(r)
	return ok && low <= port && port <= high
}

func firstPort(r model.PortRule) (int, bool) {
	low, _, ok := portRange(r)
	if r.Ports == "*" {
		low = anyPort
	}
	return low, ok
}

func portRange(r model.PortRule) (low, high int, ok bool) {
	if r.Proto != "tcp" && r.Proto != "udp" {
		return 0, 0, false
	}
	if r.Ports == "*" {
		return 1, 65535, true
	}
	from, to, isRange := strings.Cut(r.Ports, "-")
	if !isRange {
		to = from
	}
	low, errLow := strconv.Atoi(from)
	high, errHigh := strconv.Atoi(to)
	return low, high, errLow == nil && errHigh == nil
}

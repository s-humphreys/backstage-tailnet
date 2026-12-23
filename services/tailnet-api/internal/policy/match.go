package policy

import (
	"net/netip"
	"slices"
	"strings"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

// matcher returns the parts of a node that a selector covers: nothing,
// wholeNode, or addresses and ranges inside a subnet. For a destination, src
// is the source it is reached from.
type matcher func(n, src *model.Node) []string

// wholeNode is the part that is all of a node.
const wholeNode = ""

func none(_, _ *model.Node) []string { return nil }

// where matches whole nodes.
func where(matches func(n *model.Node) bool) matcher {
	return func(n, _ *model.Node) []string {
		if matches(n) {
			return []string{wholeNode}
		}
		return nil
	}
}

// merge combines parts of one node.
func merge(a, b []string) []string {
	if slices.Contains(a, wholeNode) || slices.Contains(b, wholeNode) {
		return []string{wholeNode}
	}
	for _, part := range b {
		if !slices.Contains(a, part) {
			a = append(a, part)
		}
	}
	return a
}

// userRoles are the autogroups named after a role in the tailnet.
var userRoles = []string{"owner", "admin", "it-admin", "network-admin", "billing-admin", "auditor"}

// source returns what a source selector matches, and the parts of it that
// aren't supported.
func (p *Policy) source(sel string) (matcher, []string) {
	switch sel {
	case "*", "autogroup:danger-all":
		return where(func(n *model.Node) bool { return true }), nil
	case "autogroup:shared":
		return where(func(n *model.Node) bool { return n.Kind == model.KindUser }), nil
	}
	return p.common(sel, nil)
}

// destination is source, for destinations.
func (p *Policy) destination(sel string) (matcher, []string) {
	switch {
	case sel == "*":
		return where(func(n *model.Node) bool { return n.Kind != model.KindInternet }), nil
	case sel == "autogroup:internet":
		return where(func(n *model.Node) bool { return n.Kind == model.KindInternet }), nil
	case sel == "autogroup:self":
		return func(n, src *model.Node) []string {
			if ownDevice(n) && ownDevice(src) && n.Login != "" && strings.EqualFold(n.Login, src.Login) {
				return []string{wholeNode}
			}
			return nil
		}, nil
	case strings.HasPrefix(sel, "svc:"):
		return where(func(n *model.Node) bool { return n.ID == sel }), nil
	}
	return p.common(sel, nil)
}

// common handles the selectors that mean the same on both sides. seen has the
// groups and IP sets being expanded, which could refer to each other.
func (p *Policy) common(sel string, seen []string) (matcher, []string) {
	kind, name, _ := strings.Cut(sel, ":")
	switch {
	case kind == "tag":
		return where(func(n *model.Node) bool { return !n.External && slices.Contains(n.Tags, sel) }), nil
	case kind == "group":
		if slices.Contains(seen, sel) {
			return none, nil
		}
		if members, ok := p.Groups[sel]; ok {
			return p.anyOf(members, append(seen, sel))
		}
	case kind == "ipset":
		if slices.Contains(seen, sel) {
			return none, nil
		}
		if entries, ok := p.IPSets[sel]; ok {
			return p.anyOf(entries, append(seen, sel))
		}
	case sel == "autogroup:member":
		return where(func(n *model.Node) bool { return ownDevice(n) }), nil
	case sel == "autogroup:tagged":
		return where(func(n *model.Node) bool {
			return n.Kind == model.KindDevice && !n.External && len(n.Tags) > 0
		}), nil
	case kind == "autogroup" && slices.Contains(userRoles, name):
		return where(func(n *model.Node) bool { return ownDevice(n) && n.Role == name }), nil
	case strings.HasPrefix(sel, "user:*@"):
		domain := strings.ToLower(strings.TrimPrefix(sel, "user:*"))
		return where(func(n *model.Node) bool {
			return hasUser(n) && strings.HasSuffix(strings.ToLower(n.Login), domain)
		}), nil
	case strings.Contains(sel, "@"):
		return where(func(n *model.Node) bool { return hasUser(n) && strings.EqualFold(n.Login, sel) }), nil
	}

	addr := sel
	if host, ok := p.Hosts[sel]; ok {
		addr = host
	}
	if want, ok := parsePrefix(addr); ok {
		return func(n, _ *model.Node) (parts []string) {
			for _, a := range n.Addresses {
				have, ok := parsePrefix(a)
				switch {
				case !ok || !want.Overlaps(have):
				case want.Bits() <= have.Bits():
					return []string{wholeNode}
				default:
					parts = append(parts, addr)
				}
			}
			return parts
		}, nil
	}
	return none, []string{sel}
}

// isAddress says whether a selector is an address, a range, or a name for some.
func (p *Policy) isAddress(sel string) bool {
	if host, ok := p.Hosts[sel]; ok {
		sel = host
	}
	_, ok := parsePrefix(sel)
	return ok || strings.HasPrefix(sel, "ipset:")
}

func (p *Policy) anyOf(selectors, seen []string) (matcher, []string) {
	var matchers []matcher
	var unsupported []string
	for _, sel := range selectors {
		m, bad := p.common(strings.TrimPrefix(sel, "add "), seen)
		matchers = append(matchers, m)
		unsupported = append(unsupported, bad...)
	}
	return func(n, src *model.Node) (parts []string) {
		for _, m := range matchers {
			parts = merge(parts, m(n, src))
		}
		return parts
	}, unsupported
}

// ownDevice is a device in the tailnet that belongs to a user.
func ownDevice(n *model.Node) bool {
	return n.Kind == model.KindDevice && !n.External && len(n.Tags) == 0
}

func hasUser(n *model.Node) bool { return ownDevice(n) || n.Kind == model.KindUser }

func parsePrefix(s string) (netip.Prefix, bool) {
	if prefix, err := netip.ParsePrefix(s); err == nil {
		return prefix.Masked(), true
	}
	addr, err := netip.ParseAddr(s)
	if err != nil {
		return netip.Prefix{}, false
	}
	return netip.PrefixFrom(addr, addr.BitLen()), true
}

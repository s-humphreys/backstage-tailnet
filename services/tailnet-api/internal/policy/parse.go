// Package policy works out who can reach what from a tailnet policy file.
package policy

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/tailscale/hujson"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

// Policy is the part of a policy file that decides network access.
type Policy struct {
	Groups, IPSets map[string][]string
	Hosts          map[string]string
	Rules          []ParsedRule
	// Warnings are about the parts of rules that couldn't be read.
	Warnings []string
}

// ParsedRule is an ACL or a grant.
type ParsedRule struct {
	model.Rule
	// Grant is false for an ACL. The two treat "*" differently.
	Grant bool
	// Src and Dst are selectors, without ports.
	Src, Dst []string
	// Caps[i] is what the rule opens on Dst[i].
	Caps [][]Cap
	// Conditional access also depends on the device's posture or its route.
	Conditional bool
}

// Cap is some ports of a protocol.
type Cap struct{ Proto, Ports string }

type rawPolicy struct {
	Groups            map[string][]string `json:"groups"`
	IPSets            map[string][]string `json:"ipsets"`
	Hosts             map[string]string   `json:"hosts"`
	DefaultSrcPosture []string            `json:"defaultSrcPosture"`
}

type rawACL struct {
	Src        []string `json:"src"`
	Dst        []string `json:"dst"`
	Users      []string `json:"users"` // the old name of src
	Ports      []string `json:"ports"` // the old name of dst
	Proto      string   `json:"proto"`
	SrcPosture []string `json:"srcPosture"`
}

type rawGrant struct {
	Src        []string `json:"src"`
	Dst        []string `json:"dst"`
	IP         []string `json:"ip"`
	SrcPosture []string `json:"srcPosture"`
	Via        []string `json:"via"`
}

// Parse reads a policy file, which is JSON with comments and trailing commas.
func Parse(text string) (*Policy, error) {
	src := []byte(text)
	root, err := hujson.Parse(src)
	if err != nil {
		return nil, fmt.Errorf("parse policy: %w", err)
	}
	obj, ok := root.Value.(*hujson.Object)
	if !ok {
		return nil, fmt.Errorf("parse policy: not an object")
	}

	var raw rawPolicy
	if err := decode(root, &raw); err != nil {
		return nil, fmt.Errorf("parse policy: %w", err)
	}
	p := &Policy{Groups: raw.Groups, IPSets: raw.IPSets, Hosts: raw.Hosts}

	// With neither section, Tailscale allows everything. An empty "acls"
	// section allows nothing.
	restricted := false
	for _, section := range []string{"acls", "grants"} {
		rules, found, err := elements(obj, section)
		if err != nil {
			return nil, err
		}
		restricted = restricted || found
		for i, v := range rules {
			r := ParsedRule{
				Rule: model.Rule{
					ID:   fmt.Sprintf("%s[%d]", section, i),
					Line: 1 + bytes.Count(src[:v.StartOffset], []byte("\n")),
					Text: unindent(string(src[v.StartOffset:v.EndOffset])),
				},
				Grant: section == "grants",
			}
			var unsupported []string
			if r.Grant {
				unsupported, err = r.readGrant(v)
			} else {
				unsupported, err = r.readACL(v)
			}
			if err != nil {
				p.warn(r, "can't be read, so its access isn't shown")
			}
			for _, s := range unsupported {
				p.warnUnsupported(r, s)
			}
			if len(raw.DefaultSrcPosture) > 0 {
				r.Conditional = true
			}
			p.Rules = append(p.Rules, r)
		}
	}
	if !restricted {
		p.Rules = []ParsedRule{{
			Rule: model.Rule{ID: "default", Text: "The policy has no access rules, so Tailscale allows everything."},
			Src:  []string{"*"},
			Dst:  []string{"*"},
			Caps: [][]Cap{{{"tcp", "*"}, {"udp", "*"}, {"icmp", "*"}}},
		}}
	}
	return p, nil
}

// unindent removes the indentation that all lines but the first have, which is
// from the rule's place in the file.
func unindent(text string) string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	rest := lines[1:]
	indent, found := "", false
	for i, line := range rest {
		code := strings.TrimLeft(line, " \t")
		if code == "" {
			rest[i] = ""
			continue
		}
		own := line[:len(line)-len(code)]
		if !found {
			indent, found = own, true
		}
		for !strings.HasPrefix(own, indent) {
			indent = indent[:len(indent)-1]
		}
	}
	for i, line := range rest {
		rest[i] = strings.TrimPrefix(line, indent)
	}
	return strings.Join(lines, "\n")
}

func (p *Policy) warnUnsupported(r ParsedRule, what string) {
	p.warn(r, fmt.Sprintf("%q isn't supported, so its access may be wrong", what))
}

func (p *Policy) warn(r ParsedRule, problem string) {
	w := fmt.Sprintf("%s (line %d): %s", r.ID, r.Line, problem)
	if !slices.Contains(p.Warnings, w) {
		p.Warnings = append(p.Warnings, w)
	}
}

// readACL fills in the rule from an ACL. It returns the destinations it
// couldn't read, and leaves them out.
func (r *ParsedRule) readACL(v hujson.Value) (unsupported []string, err error) {
	var acl rawACL
	if err := decode(v, &acl); err != nil {
		return nil, err
	}
	r.Src = append(acl.Src, acl.Users...)
	r.Conditional = len(acl.SrcPosture) > 0
	for _, dst := range append(acl.Dst, acl.Ports...) {
		i := strings.LastIndex(dst, ":")
		if i < 0 || !validPorts(dst[i+1:]) {
			unsupported = append(unsupported, dst)
			continue
		}
		host, ports := strings.Trim(dst[:i], "[]"), dst[i+1:]
		var caps []Cap
		for port := range strings.SplitSeq(ports, ",") {
			port = strings.TrimSpace(port)
			if acl.Proto == "" {
				caps = append(caps, Cap{"tcp", port}, Cap{"udp", port})
			} else {
				caps = append(caps, Cap{protoName(acl.Proto), port})
			}
		}
		r.Dst = append(r.Dst, host)
		r.Caps = append(r.Caps, withPing(caps))
	}
	return unsupported, nil
}

// readGrant is readACL for a grant, and returns the capabilities it couldn't
// read.
func (r *ParsedRule) readGrant(v hujson.Value) (unsupported []string, err error) {
	var grant rawGrant
	if err := decode(v, &grant); err != nil {
		return nil, err
	}
	r.Src, r.Dst = grant.Src, grant.Dst
	r.Conditional = len(grant.SrcPosture) > 0 || len(grant.Via) > 0
	var caps []Cap
	for _, ip := range grant.IP {
		proto, ports, hasProto := strings.Cut(ip, ":")
		switch {
		case hasProto && validPorts(ports):
			caps = append(caps, Cap{protoName(proto), ports})
		case !hasProto && validPorts(ip):
			caps = append(caps, Cap{"tcp", ip}, Cap{"udp", ip})
		default:
			unsupported = append(unsupported, ip)
		}
	}
	caps = withPing(caps)
	for range r.Dst {
		r.Caps = append(r.Caps, caps)
	}
	return unsupported, nil
}

// withPing adds ping, which Tailscale lets through between any two addresses
// that a rule opens anything between.
func withPing(caps []Cap) []Cap {
	ping := Cap{"icmp", "*"}
	if len(caps) == 0 || slices.Contains(caps, ping) {
		return caps
	}
	return append(caps, ping)
}

var portsPattern = regexp.MustCompile(`^(\*|\d+(-\d+)?)( *, *(\*|\d+(-\d+)?))*$`)

func validPorts(ports string) bool { return portsPattern.MatchString(ports) }

func protoName(proto string) string {
	switch proto = strings.ToLower(proto); proto {
	case "1":
		return "icmp"
	case "6":
		return "tcp"
	case "17":
		return "udp"
	}
	return proto
}

// elements returns the items of a list in obj, and whether obj has it.
func elements(obj *hujson.Object, name string) ([]hujson.Value, bool, error) {
	for _, m := range obj.Members {
		key, ok := m.Name.Value.(hujson.Literal)
		if !ok || !strings.EqualFold(key.String(), name) {
			continue
		}
		if m.Value.Value.Kind() == 'n' {
			return nil, false, nil
		}
		list, ok := m.Value.Value.(*hujson.Array)
		if !ok {
			return nil, false, fmt.Errorf("parse policy: %q isn't a list", name)
		}
		return list.Elements, true, nil
	}
	return nil, false, nil
}

func decode(v hujson.Value, into any) error {
	v = v.Clone()
	v.Standardize()
	return json.Unmarshal(v.Pack(), into)
}

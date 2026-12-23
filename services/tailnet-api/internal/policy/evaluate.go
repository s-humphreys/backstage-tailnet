package policy

import (
	"slices"
	"strings"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

// Evaluate returns the access that each node has to each other one, in order
// of source then destination, and a warning for each part of the policy it
// couldn't evaluate.
func Evaluate(p *Policy, nodes []model.Node) ([]model.Edge, []string) {
	type pair struct{ src, dst string }
	access := map[pair][]model.PortRule{}

	for _, rule := range p.Rules {
		if !slices.ContainsFunc(rule.Caps, func(caps []Cap) bool { return len(caps) > 0 }) {
			continue // A grant of application capabilities, which opens no ports.
		}
		warn := func(selectors []string) {
			for _, sel := range selectors {
				p.warnUnsupported(rule, sel)
			}
		}

		// The nodes that the rule applies to, and which part of each.
		type source struct {
			parts []string
			// Whether a selector other than an address matched.
			named bool
		}
		sources := map[*model.Node]source{}
		for _, sel := range rule.Src {
			matches, unsupported := p.source(sel)
			warn(unsupported)
			named := !p.isAddress(sel)
			for i := range nodes {
				if n := &nodes[i]; canStart(n) {
					if parts := matches(n, nil); len(parts) > 0 {
						s := sources[n]
						sources[n] = source{merge(s.parts, parts), s.named || named}
					}
				}
			}
		}
		for i, sel := range rule.Dst {
			matches, unsupported := p.destination(sel)
			warn(unsupported)
			for src, from := range sources {
				for j := range nodes {
					dst := &nodes[j]
					if src.ID == dst.ID || !canReceive(dst, src) {
						continue
					}
					key := pair{src.ID, dst.ID}
					for _, dstPart := range matches(dst, src) {
						for _, srcPart := range from.parts {
							for _, c := range rule.Caps[i] {
								port := model.PortRule{
									Proto: c.Proto, Ports: c.Ports, RuleID: rule.ID,
									OnlySrc: srcPart, OnlyDst: dstPart,
									// Shared machines: people only reach the ones
									// shared with them, and the owner's own rules
									// apply too.
									Conditional:  rule.Conditional || src.Kind == model.KindUser || dst.External,
									SrcByAddress: !from.named,
								}
								if !slices.Contains(access[key], port) {
									access[key] = append(access[key], port)
								}
							}
						}
					}
				}
			}
		}
	}

	edges := make([]model.Edge, 0, len(access))
	for key, ports := range access {
		edges = append(edges, model.Edge{Src: key.src, Dst: key.dst, Ports: ports})
	}
	slices.SortFunc(edges, func(a, b model.Edge) int {
		if c := strings.Compare(a.Src, b.Src); c != 0 {
			return c
		}
		return strings.Compare(a.Dst, b.Dst)
	})
	return edges, append([]string{}, p.Warnings...)
}

// canStart says whether a node can open connections. A device shared in from
// another tailnet can't, whatever the policy says.
func canStart(n *model.Node) bool {
	switch n.Kind {
	case model.KindDevice:
		return !n.External && !n.Pending && !n.Locked
	case model.KindSubnet, model.KindUser:
		return true
	}
	return false
}

// canReceive says whether src could reach a node if the policy allows it.
func canReceive(n, src *model.Node) bool {
	if n.Kind == model.KindUser || n.BlocksIncoming || n.Pending || n.Locked {
		return false
	}
	// Only a tailnet's own devices can be shared with someone outside it.
	return src.Kind != model.KindUser || n.Kind == model.KindDevice && !n.External
}

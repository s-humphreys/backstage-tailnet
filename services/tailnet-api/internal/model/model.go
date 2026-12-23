// Package model holds the types the service returns as JSON.
package model

import "time"

// Kind says what a node is.
type Kind string

const (
	KindDevice   Kind = "device"
	KindService  Kind = "service"
	KindSubnet   Kind = "subnet"
	KindInternet Kind = "internet"
	// KindUser is someone outside the tailnet that a machine is shared with.
	KindUser Kind = "user"
)

// InternetID is the ID of the node that stands for the internet, reached
// through an exit node.
const InternetID = "internet"

// Node is anything on the tailnet that access rules apply to.
type Node struct {
	// ID is the device's nodeId, a service's "svc:name", a subnet's CIDR,
	// InternetID, or "user:" and a user ID.
	ID   string `json:"id"`
	Kind Kind   `json:"kind"`
	// Name is the first label of the MagicDNS name. A device shared in from
	// another tailnet can have the same one as a device here.
	Name      string   `json:"name"`
	DNSName   string   `json:"dnsName,omitempty"`
	Addresses []string `json:"addresses"`
	// Owner is the display name of the device's user. Tagged devices have none.
	Owner string   `json:"owner,omitempty"`
	Tags  []string `json:"tags"`
	OS    string   `json:"os,omitempty"`
	// Online is nil for anything but a device.
	Online   *bool      `json:"online,omitempty"`
	LastSeen *time.Time `json:"lastSeen,omitempty"`
	// External devices are shared in from another tailnet.
	External bool `json:"external"`
	// Pending devices wait for an admin to approve them, and have no access.
	Pending bool `json:"pending"`
	// Locked devices are kept out by Tailnet Lock, because their key isn't
	// signed, and have no access.
	Locked bool `json:"locked"`
	// Via has the IDs of the devices that route to a subnet or the internet.
	Via []string `json:"via,omitempty"`

	// The rest is needed to evaluate rules, and never returned.

	Login          string `json:"-"`
	Role           string `json:"-"`
	BlocksIncoming bool   `json:"-"`
}

// PortRule is some ports that a rule opens.
type PortRule struct {
	// Proto is "tcp", "udp", "icmp" or an IANA protocol number.
	Proto string `json:"proto"`
	// Ports is a port, a range such as "80-443", or "*".
	Ports  string `json:"ports"`
	RuleID string `json:"ruleId"`
	// OnlySrc and OnlyDst are set when a rule covers part of a subnet, such as
	// one address in it.
	OnlySrc string `json:"onlySrc,omitempty"`
	OnlyDst string `json:"onlyDst,omitempty"`
	// Conditional access also depends on the device's posture or its route.
	Conditional bool `json:"conditional"`
	// SrcByAddress is set when the rule names the source only by its address,
	// not by its user or tag. It's for verify, and never returned.
	SrcByAddress bool `json:"-"`
}

// Edge is the access one node has to another.
type Edge struct {
	Src   string     `json:"src"`
	Dst   string     `json:"dst"`
	Ports []PortRule `json:"ports"`
}

// Rule is an access rule in the policy file.
type Rule struct {
	// ID is the rule's place in the policy, such as "acls[0]", or "default".
	ID string `json:"id"`
	// Line is where the rule starts, from 1. The default rule has 0.
	Line int `json:"line"`
	// Text is as written, but without its indentation in the file.
	Text string `json:"text"`
}

// Snapshot is the whole tailnet at one moment.
type Snapshot struct {
	GeneratedAt time.Time `json:"generatedAt"`
	// Stale means that Tailscale couldn't be reached since GeneratedAt.
	Stale    bool     `json:"stale"`
	Error    string   `json:"error,omitempty"`
	Nodes    []Node   `json:"nodes"`
	Edges    []Edge   `json:"edges"`
	Rules    []Rule   `json:"rules"`
	Warnings []string `json:"warnings"`
}

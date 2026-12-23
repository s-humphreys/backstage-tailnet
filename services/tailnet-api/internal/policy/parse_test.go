package policy

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func mustParse(t *testing.T, text string) *Policy {
	t.Helper()
	p, err := Parse(text)
	require.NoError(t, err)
	return p
}

func TestParseACL(t *testing.T) {
	p := mustParse(t, `{"acls": [{"action": "accept", "src": ["group:a"], "dst": ["tag:web:80,443", "10.0.0.0/8:*"]}]}`)

	require.Len(t, p.Rules, 1)
	r := p.Rules[0]
	assert.Equal(t, "acls[0]", r.ID)
	assert.False(t, r.Grant)
	assert.Equal(t, []string{"group:a"}, r.Src)
	assert.Equal(t, []string{"tag:web", "10.0.0.0/8"}, r.Dst)
	assert.ElementsMatch(t, []Cap{{"tcp", "80"}, {"udp", "80"}, {"tcp", "443"}, {"udp", "443"}, {"icmp", "*"}}, r.Caps[0])
	assert.ElementsMatch(t, []Cap{{"tcp", "*"}, {"udp", "*"}, {"icmp", "*"}}, r.Caps[1])
}

func TestParseACLProto(t *testing.T) {
	for _, proto := range []string{"tcp", "6"} {
		p := mustParse(t, `{"acls": [{"action": "accept", "proto": "`+proto+`", "src": ["*"], "dst": ["h:22"]}]}`)
		assert.Equal(t, []Cap{{"tcp", "22"}, {"icmp", "*"}}, p.Rules[0].Caps[0])
	}
}

func TestParseIPv6Dst(t *testing.T) {
	for _, dst := range []string{"[fd7a::1]:443", "fd7a::1:443"} {
		p := mustParse(t, `{"acls": [{"action": "accept", "proto": "tcp", "src": ["*"], "dst": ["`+dst+`"]}]}`)
		assert.Equal(t, []string{"fd7a::1"}, p.Rules[0].Dst)
		assert.Contains(t, p.Rules[0].Caps[0], Cap{"tcp", "443"})
	}
}

func TestParseGrantIP(t *testing.T) {
	for ip, want := range map[string][]Cap{
		"443":       {{"tcp", "443"}, {"udp", "443"}, {"icmp", "*"}},
		"udp:53":    {{"udp", "53"}, {"icmp", "*"}},
		"tcp:80-90": {{"tcp", "80-90"}, {"icmp", "*"}},
		"icmp:*":    {{"icmp", "*"}},
		"*":         {{"tcp", "*"}, {"udp", "*"}, {"icmp", "*"}},
	} {
		t.Run(ip, func(t *testing.T) {
			p := mustParse(t, `{"grants": [{"src": ["*"], "dst": ["tag:a", "tag:b"], "ip": ["`+ip+`"]}]}`)
			require.Len(t, p.Rules, 1)
			assert.True(t, p.Rules[0].Grant)
			assert.Equal(t, "grants[0]", p.Rules[0].ID)
			assert.Equal(t, [][]Cap{want, want}, p.Rules[0].Caps)
		})
	}
}

func TestParseGrantAppOnly(t *testing.T) {
	p := mustParse(t, `{"grants": [{"src": ["*"], "dst": ["tag:a"], "app": {"example.com/cap": [{}]}}]}`)
	require.Len(t, p.Rules, 1)
	require.Len(t, p.Rules[0].Caps, 1)
	assert.Empty(t, p.Rules[0].Caps[0])
}

func TestParseLegacyKeys(t *testing.T) {
	old := mustParse(t, `{"ACLs": [{"Action": "accept", "Users": ["group:a"], "Ports": ["tag:web:80"]}]}`)
	now := mustParse(t, `{"acls": [{"action": "accept", "src": ["group:a"], "dst": ["tag:web:80"]}]}`)
	assert.Equal(t, now.Rules[0].Src, old.Rules[0].Src)
	assert.Equal(t, now.Rules[0].Dst, old.Rules[0].Dst)
	assert.Equal(t, now.Rules[0].Caps, old.Rules[0].Caps)
}

func TestParseDefault(t *testing.T) {
	p := mustParse(t, `{}`)
	require.Len(t, p.Rules, 1)
	r := p.Rules[0]
	assert.Equal(t, "default", r.ID)
	assert.Zero(t, r.Line)
	assert.Equal(t, []string{"*"}, r.Src)
	assert.Equal(t, []string{"*"}, r.Dst)
	assert.Equal(t, [][]Cap{{{"tcp", "*"}, {"udp", "*"}, {"icmp", "*"}}}, r.Caps)
}

func TestParseEmptyACLs(t *testing.T) {
	assert.Empty(t, mustParse(t, `{"acls": []}`).Rules)
}

func TestParseGrantsOnly(t *testing.T) {
	p := mustParse(t, `{"grants": [{"src": ["*"], "dst": ["*"], "ip": ["22"]}]}`)
	require.Len(t, p.Rules, 1)
	assert.Equal(t, "grants[0]", p.Rules[0].ID)
}

func TestParseLineNumbers(t *testing.T) {
	p := mustParse(t, `{
  // People
  "groups": {"group:a": ["a@example.com"],},
  "acls": [
    {"action": "accept", "src": ["*"], "dst": ["*:*"]},

    /* the
       second */
    {"action": "accept", "src": ["group:a"], "dst": ["tag:x:1"]}, // trailing
  ],
}`)
	require.Len(t, p.Rules, 2)
	assert.Equal(t, 5, p.Rules[0].Line)
	assert.Equal(t, 9, p.Rules[1].Line)
	assert.Equal(t, `{"action": "accept", "src": ["group:a"], "dst": ["tag:x:1"]}`, p.Rules[1].Text)
	assert.Equal(t, []string{"a@example.com"}, p.Groups["group:a"])
}

func TestParseConditional(t *testing.T) {
	p := mustParse(t, `{"grants": [
		{"src": ["*"], "dst": ["*"], "ip": ["*"], "srcPosture": ["posture:x"]},
		{"src": ["*"], "dst": ["*"], "ip": ["*"], "via": ["tag:r"]},
		{"src": ["*"], "dst": ["*"], "ip": ["*"], "via": []}
	]}`)
	assert.True(t, p.Rules[0].Conditional)
	assert.True(t, p.Rules[1].Conditional)
	assert.False(t, p.Rules[2].Conditional)
}

func TestParseDefaultPosture(t *testing.T) {
	p := mustParse(t, `{"defaultSrcPosture": ["posture:x"], "acls": [{"action": "accept", "src": ["*"], "dst": ["*:*"]}]}`)
	assert.True(t, p.Rules[0].Conditional)
}

func TestParseInvalid(t *testing.T) {
	for _, text := range []string{`{`, `[]`, `{"acls": {}}`} {
		_, err := Parse(text)
		assert.Error(t, err, text)
	}
}

// One rule in a syntax this doesn't know must not hide all the others.
func TestParseUnreadableRules(t *testing.T) {
	for rule, want := range map[string]string{
		`{"src": "x"}`:                               `acls[0] (line 1): can't be read, so its access isn't shown`,
		`{"src": ["*"], "dst": ["no-port"]}`:         `acls[0] (line 1): "no-port" isn't supported, so its access may be wrong`,
		`{"src": ["*"], "dst": ["tag:web"]}`:         `acls[0] (line 1): "tag:web" isn't supported, so its access may be wrong`,
		`{"src": ["*"], "dst": ["tag:web:22,http"]}`: `acls[0] (line 1): "tag:web:22,http" isn't supported, so its access may be wrong`,
	} {
		p := mustParse(t, `{"acls": [`+rule+`, {"src": ["*"], "dst": ["tag:ok:22"]}]}`)
		assert.Equal(t, []string{want}, p.Warnings)
		require.Len(t, p.Rules, 2, "the rule is still listed")
		assert.Empty(t, p.Rules[0].Dst)
		assert.Equal(t, []string{"tag:ok"}, p.Rules[1].Dst)
	}
	p := mustParse(t, `{"grants": [{"src": ["*"], "dst": ["tag:a"], "ip": ["tcp", "22"]}]}`)
	assert.Equal(t, []string{`grants[0] (line 1): "tcp" isn't supported, so its access may be wrong`}, p.Warnings)
	assert.Equal(t, [][]Cap{{{"tcp", "22"}, {"udp", "22"}, {"icmp", "*"}}}, p.Rules[0].Caps)
}

// A rule is indented for its place in the file, not for being shown alone.
func TestRuleTextIndent(t *testing.T) {
	for name, c := range map[string]struct{ rule, want string }{
		"spaces":     {"{\n            \"src\": [\"*\"],\n\n            \"dst\": [\"*:*\"],\n        }", "{\n    \"src\": [\"*\"],\n\n    \"dst\": [\"*:*\"],\n}"},
		"tabs":       {"{\n\t\t\t\"src\": [\"*\"],\n\t\t\t\"dst\": [\"*:*\"],\n\t\t}", "{\n\t\"src\": [\"*\"],\n\t\"dst\": [\"*:*\"],\n}"},
		"CRLF":       {"{\r\n    \"src\": [\"*\"], \"dst\": [\"*:*\"]\r\n  }", "{\n  \"src\": [\"*\"], \"dst\": [\"*:*\"]\n}"},
		"blank line": {"{\n    \"src\": [\"*\"], \"dst\": [\"*:*\"]\n \n  }", "{\n  \"src\": [\"*\"], \"dst\": [\"*:*\"]\n\n}"},
		"no indent":  {"{\n\"src\": [\"*\"], \"dst\": [\"*:*\"]\n}", "{\n\"src\": [\"*\"], \"dst\": [\"*:*\"]\n}"},
	} {
		p := mustParse(t, "{\"acls\": [\n        "+c.rule+",\n]}")
		assert.Equal(t, c.want, p.Rules[0].Text, name)
	}
}

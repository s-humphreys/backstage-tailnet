package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/s-humphreys/backstage-tailnet/services/tailnet-api/internal/model"
)

type schema struct {
	Ref        string            `json:"$ref"`
	Type       any               `json:"type"`
	Required   []string          `json:"required"`
	Properties map[string]schema `json:"properties"`
	Items      *schema           `json:"items"`
	Enum       []string          `json:"enum"`
}

type document struct {
	Paths      map[string]any `json:"paths"`
	Components struct {
		Schemas map[string]schema `json:"schemas"`
	} `json:"components"`
}

func readDefinition(t *testing.T) document {
	t.Helper()
	w := httptest.NewRecorder()
	New(&fakeSource{}, time.Minute).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/openapi.json", nil))
	var d document
	if err := json.Unmarshal(w.Body.Bytes(), &d); w.Code != http.StatusOK || err != nil {
		t.Fatalf("got %d, %v", w.Code, err)
	}
	return d
}

func TestDefinitionMatchesTheModel(t *testing.T) {
	d := readDefinition(t)
	described := map[string]bool{"Error": true}
	d.compare(t, "Snapshot", reflect.TypeFor[model.Snapshot](), described)
	for name := range d.Components.Schemas {
		if !described[name] {
			t.Errorf("%s: nothing returns it", name)
		}
	}
}

// compare checks a schema against the struct that's returned, and those in it.
func (d document) compare(t *testing.T, name string, typ reflect.Type, seen map[string]bool) {
	t.Helper()
	if seen[name] {
		return
	}
	seen[name] = true
	s, ok := d.Components.Schemas[name]
	if !ok {
		t.Errorf("%s: missing", name)
		return
	}
	var fields, required []string
	for f := range typ.Fields() {
		field, options, _ := strings.Cut(f.Tag.Get("json"), ",")
		if field == "-" {
			continue
		}
		fields = append(fields, field)
		if options == "" {
			required = append(required, field)
		}
		property, ok := s.Properties[field]
		if !ok {
			t.Errorf("%s.%s: missing", name, field)
			continue
		}
		d.compareValue(t, name+"."+field, property, f.Type, seen)
	}
	for field := range s.Properties {
		if !slices.Contains(fields, field) {
			t.Errorf("%s.%s: isn't returned", name, field)
		}
	}
	slices.Sort(required)
	slices.Sort(s.Required)
	if !slices.Equal(required, s.Required) {
		t.Errorf("%s: requires %v, want %v", name, s.Required, required)
	}
}

func (d document) compareValue(t *testing.T, at string, s schema, typ reflect.Type, seen map[string]bool) {
	t.Helper()
	if typ.Kind() == reflect.Pointer {
		typ = typ.Elem()
	}
	ref := strings.TrimPrefix(s.Ref, "#/components/schemas/")
	if typ.Kind() == reflect.Struct && typ != reflect.TypeFor[time.Time]() {
		if ref != typ.Name() {
			t.Errorf("%s: refers to %q, want %s", at, ref, typ.Name())
		}
		d.compare(t, typ.Name(), typ, seen)
		return
	}
	if ref != "" {
		seen[ref] = true
		s = d.Components.Schemas[ref]
	}
	var want any
	switch typ.Kind() {
	case reflect.String, reflect.Struct:
		want = "string"
	case reflect.Bool:
		want = "boolean"
	case reflect.Int, reflect.Int64:
		want = "integer"
	case reflect.Float64:
		want = "number"
	case reflect.Slice:
		want = "array"
	}
	got := s.Type
	if types, ok := got.([]any); ok { // such as [number, null]
		got = types[0]
	}
	if want == nil || got != want {
		t.Errorf("%s: is %v, want %v", at, got, want)
		return
	}
	if want == "array" {
		if s.Items == nil {
			t.Errorf("%s: has no items", at)
			return
		}
		d.compareValue(t, at+"[]", *s.Items, typ.Elem(), seen)
	}
}

func TestDefinitionMatchesTheEndpoints(t *testing.T) {
	h := New(&fakeSource{}, time.Minute)
	d := readDefinition(t)
	for path := range d.Paths {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusOK {
			t.Errorf("%s: got %d", path, w.Code)
		}
	}
}

func TestDefinitionListsEveryKind(t *testing.T) {
	want := []string{
		string(model.KindDevice), string(model.KindService), string(model.KindSubnet),
		string(model.KindInternet), string(model.KindUser),
	}
	if got := readDefinition(t).Components.Schemas["Node"].Properties["kind"].Enum; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

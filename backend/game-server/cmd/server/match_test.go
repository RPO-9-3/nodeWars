package main

import (
	"encoding/json"
	"testing"
)

func TestNewMatch(t *testing.T) {
	var m match
	if err := json.Unmarshal(newMatch(), &m); err != nil {
		t.Fatal(err)
	}
	if len(m.Nodes) != 29 || len(m.Links) != 68 || m.Turn != 1 || m.ID == "" {
		t.Fatal("invalid starting match")
	}
	reached := map[int]bool{0: true}
	for _, edge := range m.Links {
		a, b := edge[0], edge[1]
		if a >= b || b >= len(m.Nodes) {
			t.Fatal(edge)
		}
		if reached[a] {
			reached[b] = true
		}
	}
	if len(reached) != 29 || m.Nodes[11].Base != "home" || m.Nodes[17].Base != "away" {
		t.Fatal("invalid topology")
	}
}

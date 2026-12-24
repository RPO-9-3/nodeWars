package main

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
)

type node struct {
	ID      string `json:"id"`
	X       int    `json:"x"`
	Row     int    `json:"row"`
	Base    string `json:"base"`
	Control string `json:"control,omitempty"`
	Shield  bool   `json:"shield,omitempty"`
}

type match struct {
	ID       string   `json:"id"`
	Nodes    []node   `json:"nodes"`
	Links    [][2]int `json:"links"`
	Turn     int      `json:"turn"`
	Deadline int64    `json:"deadline,omitempty"`
	TimedOut bool     `json:"timedOut,omitempty"`
	ActiveID int64    `json:"activeId,omitempty"`
}

func newMatch() []byte {
	m := match{ID: rand.Text(), Turn: 1}
	for row, width := range []int{5, 6, 7, 6, 5} {
		for col := 0; col < width; col++ {
			x := 7 - width + 2*col
			base := "neutral"
			if x == 0 {
				base = "home"
			} else if x == 12 {
				base = "away"
			}
			for i, n := range m.Nodes {
				dx := x - n.X
				if (row == n.Row && dx == 2) || (row == n.Row+1 && (dx == 1 || dx == -1)) {
					m.Links = append(m.Links, [2]int{i, len(m.Nodes)})
				}
			}
			m.Nodes = append(m.Nodes, node{ID: fmt.Sprintf("%c%d", 'A'+row, col+1), X: x, Row: row, Base: base})
		}
	}
	data, err := json.Marshal(m)
	if err != nil {
		panic(err)
	}
	return data
}

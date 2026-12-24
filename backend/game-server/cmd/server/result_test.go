package main

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/redis/go-redis/v9"
)

func TestMatchResults(t *testing.T) {
	addr := os.Getenv("TEST_REDIS_ADDR")
	if addr == "" {
		t.Skip("set TEST_REDIS_ADDR to run Redis integration tests")
	}
	db := redis.NewClient(&redis.Options{Addr: addr})
	defer db.Close()
	script := redis.NewScript(timerHelpers + `
 local room=cjson.decode(ARGV[1])
 advance(room,true)
 return cjson.encode(room)
 `)
	for _, tc := range []struct {
		home, away, turn, winner int
		reason                   string
	}{
		{14, 1, 59, 0, ""}, {15, 1, 27, 1, "majority"}, {1, 15, 28, 2, "majority"},
		{12, 12, 60, 0, "limit"}, {12, 13, 60, 2, "limit"}, {15, 14, 60, 1, "majority"},
	} {
		var m match
		if err := json.Unmarshal(newMatch(), &m); err != nil {
			t.Fatal(err)
		}
		m.Turn = tc.turn
		m.ActiveID = 1
		home, away := tc.home-1, tc.away-1
		for i, n := range m.Nodes {
			if n.Base != "neutral" {
				continue
			}
			if home > 0 {
				m.Nodes[i].Control = "home"
				home--
			} else if away > 0 {
				m.Nodes[i].Control = "away"
				away--
			}
		}
		data, _ := json.Marshal(map[string]any{"ownerId": 1, "guestId": 2, "status": "playing", "match": m})
		raw, err := script.Run(context.Background(), db, nil, data).Text()
		if err != nil {
			t.Fatal(err)
		}
		var room struct {
			Status string
			Match  struct {
				Result struct {
					Reason               string
					WinnerID, Home, Away int
				}
			}
		}
		if err = json.Unmarshal([]byte(raw), &room); err != nil {
			t.Fatal(err)
		}
		r := room.Match.Result
		if r.Reason != tc.reason || r.WinnerID != tc.winner || (tc.reason != "" && (room.Status != "finished" || r.Home != tc.home || r.Away != tc.away)) {
			t.Errorf("%+v got %+v", tc, room)
		}
	}
}

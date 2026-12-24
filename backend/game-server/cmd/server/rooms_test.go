package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRoomRequiresSession(t *testing.T) {
	meta := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/auth/me" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer meta.Close()
	t.Setenv("META_URL", meta.URL)
	mux := http.NewServeMux()
	registerRooms(mux, nil)
	for _, tc := range []struct {
		method, kind, cookie string
		want                 int
	}{
		{"GET", "", "", 405},
		{"POST", "text/plain", "", 415},
		{"POST", "application/json", "", 401},
		{"POST", "application/json", "nw_session=expired", 401},
	} {
		r := httptest.NewRequest(tc.method, "/api/rooms", nil)
		r.Header.Set("Content-Type", tc.kind)
		r.Header.Set("Cookie", tc.cookie)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%+v: got %d", tc, w.Code)
		}
	}
}
